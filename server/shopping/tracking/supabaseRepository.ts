import type { SupabaseClient } from '@supabase/supabase-js'
import { productSearchQuery } from '../../../src/shopping/comparison/query'
import type { AlertEvent, PriceAlert, PriceSnapshot, TrackedProduct, TrackingRecord } from '../../../src/shopping/tracking/types'
import type { TrackingRepository } from './repository'

const iso = (value?: number) => value === undefined ? null : new Date(value).toISOString()
const ms = (value: string | null | undefined) => value ? new Date(value).getTime() : undefined
const num = (value: unknown): number | undefined => value === null || value === undefined ? undefined : Number(value)
const object = (value: unknown) => value as Record<string, unknown>

function productRow(product: TrackedProduct) {
  return { id: product.id, user_id: product.ownerId, source_product_id: product.sourceProductId,
    identity_hash: `${product.sourceProductId}:${productSearchQuery(product.document).identity}`,
    retailer: product.document.retailer, title: product.document.title, brand: product.document.brand ?? null,
    model: product.document.model ?? null, canonical_url: product.document.normalizedUrl,
    image_url: product.document.images[0] ?? null, selected_variant: product.document.selectedVariants ?? {},
    product_document: product.document, mode: product.mode, currency: product.currency,
    baseline_amount: product.baselineAmount ?? null, tracking_enabled: product.trackingEnabled,
    last_check_status: product.lastCheckStatus, last_check_error: product.lastCheckError ?? null,
    last_checked_at: iso(product.lastCheckedAt), next_check_at: iso(product.nextCheckAt),
    created_at: iso(product.createdAt), updated_at: iso(product.updatedAt) }
}
function snapshotRow(item: PriceSnapshot) {
  return { id: item.id, user_id: item.ownerId, tracked_product_id: item.trackedProductId,
    retailer: item.retailer, listing_url: item.listingUrl, amount: item.amount, currency: item.currency,
    original_amount: item.originalAmount ?? null, availability: item.availability ?? null, seller: item.seller ?? null,
    match_confidence: item.matchConfidence, captured_at: iso(item.capturedAt) }
}
function alertRow(item: PriceAlert) {
  return { id: item.id, user_id: item.ownerId, tracked_product_id: item.trackedProductId,
    type: item.rule.type, target_amount: item.rule.type === 'target_price' ? item.rule.targetAmount : null,
    percentage_drop: item.rule.type === 'percentage_drop' ? item.rule.percentageDrop : null,
    enabled: item.enabled, condition_met: item.conditionMet,
    last_triggered_at: iso(item.lastTriggeredAt), created_at: iso(item.createdAt), updated_at: iso(item.updatedAt) }
}
function eventRow(item: AlertEvent) {
  return { id: item.id, user_id: item.ownerId, alert_id: item.alertId,
    tracked_product_id: item.trackedProductId, title: item.title, listing_url: item.listingUrl,
    previous_price: item.previousPrice ?? null, current_price: item.currentPrice, currency: item.currency,
    triggered_at: iso(item.triggeredAt), delivered_at: iso(item.deliveredAt), status: item.status }
}
function productFromRow(raw: unknown): TrackedProduct {
  const row = object(raw)
  return { id: String(row.id), ownerId: String(row.user_id), sourceProductId: String(row.source_product_id),
    document: row.product_document as TrackedProduct['document'], mode: row.mode as TrackedProduct['mode'],
    trackingEnabled: row.tracking_enabled === true, currency: String(row.currency),
    ...(num(row.baseline_amount) !== undefined ? { baselineAmount: num(row.baseline_amount) } : {}),
    createdAt: ms(row.created_at as string)!, updatedAt: ms(row.updated_at as string)!,
    ...(ms(row.last_checked_at as string | null) ? { lastCheckedAt: ms(row.last_checked_at as string) } : {}),
    ...(ms(row.next_check_at as string | null) ? { nextCheckAt: ms(row.next_check_at as string) } : {}),
    lastCheckStatus: row.last_check_status as TrackedProduct['lastCheckStatus'],
    ...(row.last_check_error ? { lastCheckError: String(row.last_check_error) } : {}) }
}
function snapshotFromRow(raw: unknown): PriceSnapshot {
  const row = object(raw)
  return { id: String(row.id), ownerId: String(row.user_id), trackedProductId: String(row.tracked_product_id),
    retailer: String(row.retailer), listingUrl: String(row.listing_url), amount: Number(row.amount),
    currency: String(row.currency), matchConfidence: row.match_confidence as PriceSnapshot['matchConfidence'],
    capturedAt: ms(row.captured_at as string)!,
    ...(num(row.original_amount) !== undefined ? { originalAmount: num(row.original_amount) } : {}),
    ...(row.availability ? { availability: String(row.availability) } : {}),
    ...(row.seller ? { seller: String(row.seller) } : {}) }
}
function alertFromRow(raw: unknown): PriceAlert {
  const row = object(raw)
  const rule: PriceAlert['rule'] = row.type === 'target_price'
    ? { type: 'target_price', targetAmount: Number(row.target_amount) }
    : { type: 'percentage_drop', percentageDrop: Number(row.percentage_drop) }
  return { id: String(row.id), ownerId: String(row.user_id), trackedProductId: String(row.tracked_product_id),
    rule, enabled: row.enabled === true, conditionMet: row.condition_met === true,
    ...(ms(row.last_triggered_at as string | null) ? { lastTriggeredAt: ms(row.last_triggered_at as string) } : {}),
    createdAt: ms(row.created_at as string)!, updatedAt: ms(row.updated_at as string)! }
}
function eventFromRow(raw: unknown): AlertEvent {
  const row = object(raw)
  return { id: String(row.id), ownerId: String(row.user_id), alertId: String(row.alert_id),
    trackedProductId: String(row.tracked_product_id), title: String(row.title), listingUrl: String(row.listing_url),
    currentPrice: Number(row.current_price), currency: String(row.currency),
    triggeredAt: ms(row.triggered_at as string)!, status: row.status as AlertEvent['status'],
    ...(num(row.previous_price) !== undefined ? { previousPrice: num(row.previous_price) } : {}),
    ...(ms(row.delivered_at as string | null) ? { deliveredAt: ms(row.delivered_at as string) } : {}) }
}

export class SupabaseTrackingRepository implements TrackingRepository {
  constructor(private readonly db: SupabaseClient) {}
  async list(ownerId: string): Promise<TrackingRecord[]> {
    const [products, snapshots, alerts, events] = await Promise.all([
      this.db.from('tracked_products').select('*').eq('user_id', ownerId).order('updated_at', { ascending: false }).limit(100),
      this.db.from('price_snapshots').select('*').eq('user_id', ownerId).order('captured_at', { ascending: false }).limit(5_000),
      this.db.from('price_alerts').select('*').eq('user_id', ownerId).limit(200),
      this.db.from('alert_events').select('*').eq('user_id', ownerId).order('triggered_at', { ascending: false }).limit(500),
    ])
    for (const result of [products, snapshots, alerts, events]) if (result.error) throw result.error
    return (products.data ?? []).map((row) => {
      const product = productFromRow(row)
      return { product,
        snapshots: (snapshots.data ?? []).filter((item) => item.tracked_product_id === product.id).map(snapshotFromRow).reverse(),
        alerts: (alerts.data ?? []).filter((item) => item.tracked_product_id === product.id).map(alertFromRow),
        events: (events.data ?? []).filter((item) => item.tracked_product_id === product.id).map(eventFromRow) }
    })
  }
  async get(ownerId: string, id: string): Promise<TrackingRecord | undefined> {
    return (await this.list(ownerId)).find((record) => record.product.id === id)
  }
  async put(ownerId: string, record: TrackingRecord): Promise<void> {
    if (record.product.ownerId !== ownerId) throw new Error('Tracking owner mismatch.')
    const product = await this.db.from('tracked_products').upsert(productRow(record.product)).select('id').single()
    if (product.error) throw product.error
    const latest = record.snapshots.at(-1)
    if (latest) {
      const result = await this.db.from('price_snapshots').upsert(snapshotRow(latest))
      if (result.error) throw result.error
    }
    if (record.alerts.length) {
      const result = await this.db.from('price_alerts').upsert(record.alerts.map(alertRow))
      if (result.error) throw result.error
    }
    if (record.events.length) {
      const result = await this.db.from('alert_events').upsert(record.events.map(eventRow))
      if (result.error) throw result.error
    }
  }
  async remove(ownerId: string, id: string): Promise<void> {
    const result = await this.db.from('tracked_products').delete().eq('user_id', ownerId).eq('id', id)
    if (result.error) throw result.error
  }
}
