import { productSearchQuery } from '../../../src/shopping/comparison/query'
import type { ProductDocument } from '../../../src/shopping/types'
import type { ProductSearchProvider } from '../providers/types'
import type { AlertEvent, AlertRule, PriceAlert, PriceSnapshot, StartTrackingInput, TrackingRecord } from '../../../src/shopping/tracking/types'
import { evaluateAlerts } from './alerts'
import type { TrackingRepository } from './repository'
import { selectListing } from './selection'
import { shouldInsertSnapshot } from './snapshots'
import { productionLog } from '../../production'

export const CHECK_CADENCE_MS = 6 * 60 * 60 * 1_000
const validRule = (rule: AlertRule, document: ProductDocument) => rule.type === 'history_only' ||
  (rule.type === 'target_price' && Number.isFinite(rule.targetAmount) && rule.targetAmount > 0 &&
    document.price?.currency) ||
  (rule.type === 'percentage_drop' && Number.isFinite(rule.percentageDrop) && rule.percentageDrop > 0 &&
    rule.percentageDrop < 100 && document.price?.amount && document.price.amount > 0)

export function createTrackingRecord(ownerId: string, input: StartTrackingInput, now = Date.now()): TrackingRecord {
  const { document, mode, rule } = input
  if (!['same_retailer', 'lowest_match'].includes(mode) || !document.price?.currency ||
    !/^[A-Z]{3}$/.test(document.price.currency) || !Number.isFinite(document.price.amount) ||
    document.price.amount < 0 || !validRule(rule, document)) throw new Error('A current price and currency are required to start tracking.')
  const id = crypto.randomUUID()
  const product: TrackingRecord['product'] = { id, ownerId, sourceProductId: document.sourceId,
    document, mode, trackingEnabled: true, baselineAmount: document.price.amount,
    currency: document.price.currency, createdAt: now, updatedAt: now,
    nextCheckAt: now + CHECK_CADENCE_MS, lastCheckStatus: 'never' }
  const snapshot: PriceSnapshot = { id: crypto.randomUUID(), ownerId, trackedProductId: id,
    retailer: document.retailer, listingUrl: document.normalizedUrl,
    amount: document.price.amount, currency: document.price.currency,
    ...(document.originalPrice?.amount ? { originalAmount: document.originalPrice.amount } : {}),
    ...(document.availability ? { availability: document.availability } : {}),
    ...(document.seller ? { seller: document.seller } : {}), matchConfidence: 'source', capturedAt: now }
  const alert: PriceAlert[] = rule.type === 'history_only' ? [] : [{ id: crypto.randomUUID(), ownerId,
    trackedProductId: id, rule, enabled: true, conditionMet: false, createdAt: now, updatedAt: now }]
  return { product, snapshots: [snapshot], alerts: alert, events: [] }
}

export async function startTracking(ownerId: string, input: StartTrackingInput,
  repository: TrackingRepository, now = Date.now()): Promise<TrackingRecord> {
  if (!input.document.price?.currency || !validRule(input.rule, input.document))
    throw new Error('A current price and currency are required to start tracking.')
  const identity = productSearchQuery(input.document).identity
  const existing = (await repository.list(ownerId)).find((item) => item.product.sourceProductId === input.document.sourceId &&
    item.product.mode === input.mode && productSearchQuery(item.product.document).identity === identity)
  if (existing) {
    const activeRule = existing.alerts.find((alert) => alert.enabled)?.rule ?? { type: 'history_only' }
    if (JSON.stringify(activeRule) === JSON.stringify(input.rule)) return existing
    const updatedAlerts: PriceAlert[] = input.rule.type === 'history_only'
      ? existing.alerts.map((alert) => ({ ...alert, enabled: false, conditionMet: false, updatedAt: now }))
      : existing.alerts.length ? existing.alerts.map((alert, index) => index === 0
        ? { ...alert, rule: input.rule, enabled: true, conditionMet: false, updatedAt: now }
        : { ...alert, enabled: false, conditionMet: false, updatedAt: now })
        : [{ id: crypto.randomUUID(), ownerId, trackedProductId: existing.product.id,
          rule: input.rule, enabled: true, conditionMet: false, createdAt: now, updatedAt: now }]
    const updated = { ...existing, product: { ...existing.product, updatedAt: now }, alerts: updatedAlerts }
    await repository.put(ownerId, updated)
    return updated
  }
  const record = createTrackingRecord(ownerId, input, now)
  await repository.put(ownerId, record)
  return record
}

export async function checkTrackedProduct(ownerId: string, id: string, repository: TrackingRepository,
  provider: ProductSearchProvider | undefined, signal: AbortSignal, now = Date.now()): Promise<TrackingRecord> {
  const record = await repository.get(ownerId, id)
  if (!record) throw new Error('Tracked product not found.')
  if (!record.product.trackingEnabled) throw new Error('Resume tracking before checking this product.')
  const fail = async (status: TrackingRecord['product']['lastCheckStatus'], message: string) => {
    if (process.env.NODE_ENV === 'production') productionLog({ event: 'tracking_check_failed', errorCategory: status })
    const latest = await repository.get(ownerId, id)
    if (!latest) throw new Error('Tracked product was removed during the check.')
    if (!latest.product.trackingEnabled) return latest
    const updated: TrackingRecord = { ...latest, product: { ...latest.product, lastCheckedAt: now,
      nextCheckAt: now + CHECK_CADENCE_MS, lastCheckStatus: status, lastCheckError: message, updatedAt: now } }
    await repository.put(ownerId, updated)
    return updated
  }
  if (!provider) return fail('provider_error', 'Product search is not configured. Add SERPAPI_API_KEY to the server .env.')
  let candidates: Awaited<ReturnType<ProductSearchProvider['search']>>
  try { candidates = await provider.search(productSearchQuery(record.product.document), record.product.document, signal) }
  catch (error) {
    if (signal.aborted) throw error
    return fail('provider_error', process.env.NODE_ENV === 'production' ? 'Product search failed.' :
      error instanceof Error ? error.message.slice(0, 200) : 'Product search failed.')
  }
  const selected = selectListing(record.product, candidates)
  if (!selected.listing) {
    const messages = { no_match: 'No reliable matching listing was found.',
      currency_mismatch: 'Matching listings use a different currency.',
      out_of_stock: 'Matching listings are out of stock.', ok: '' }
    return fail(selected.status, messages[selected.status])
  }
  const candidate = selected.listing.candidate
  const price = candidate.price!
  const latest = await repository.get(ownerId, id)
  if (!latest) throw new Error('Tracked product was removed during the check.')
  if (!latest.product.trackingEnabled) return latest
  const previous = latest.snapshots.at(-1)
  const snapshot: PriceSnapshot = { id: crypto.randomUUID(), ownerId, trackedProductId: id,
    retailer: candidate.retailer, listingUrl: candidate.url, amount: price.amount,
    currency: price.currency!, matchConfidence: selected.listing.matchConfidence, capturedAt: now,
    ...(candidate.originalPrice?.amount ? { originalAmount: candidate.originalPrice.amount } : {}),
    ...(candidate.availability ? { availability: candidate.availability } : {}),
    ...(candidate.seller ? { seller: candidate.seller } : {}) }
  const inserted = shouldInsertSnapshot(previous, snapshot)
  const evaluated = evaluateAlerts(latest.product, latest.alerts, snapshot, previous, now)
  const updated: TrackingRecord = { product: { ...latest.product, lastCheckedAt: now,
      nextCheckAt: now + CHECK_CADENCE_MS, lastCheckStatus: 'ok', lastCheckError: undefined, updatedAt: now },
    snapshots: inserted ? [...latest.snapshots, snapshot] : latest.snapshots,
    alerts: evaluated.alerts, events: [...latest.events, ...evaluated.events] }
  await repository.put(ownerId, updated)
  return updated
}

export async function setTrackingEnabled(ownerId: string, id: string, enabled: boolean,
  repository: TrackingRepository, now = Date.now()): Promise<TrackingRecord> {
  const record = await repository.get(ownerId, id)
  if (!record) throw new Error('Tracked product not found.')
  const updated = { ...record, product: { ...record.product, trackingEnabled: enabled,
    updatedAt: now, nextCheckAt: enabled ? now : undefined } }
  await repository.put(ownerId, updated)
  return updated
}

export async function acknowledgeEvents(ownerId: string, ids: string[], repository: TrackingRepository,
  success: boolean, now = Date.now()): Promise<number> {
  let changed = 0
  for (const record of await repository.list(ownerId)) {
    const events = record.events.map((event): AlertEvent => {
      if (!ids.includes(event.id) || event.status === 'delivered') return event
      changed++
      return { ...event, status: success ? 'delivered' : 'failed', ...(success ? { deliveredAt: now } : {}) }
    })
    if (events.some((event, index) => event !== record.events[index])) await repository.put(ownerId, { ...record, events })
  }
  return changed
}
