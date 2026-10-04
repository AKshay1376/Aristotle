import { validateProductDocument } from '../../../src/shopping/validation'
import type { AlertRule, StartTrackingInput } from '../../../src/shopping/tracking/types'
import type { ProductSearchProvider } from '../providers/types'
import type { TrackingRepository } from './repository'
import { acknowledgeEvents, checkTrackedProduct, setTrackingEnabled, startTracking } from './tracker'

export class TrackingRequestError extends Error {
  constructor(public readonly status: number, message: string) { super(message) }
}
const object = (value: unknown): Record<string, unknown> | undefined =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined
const id = (value: unknown): string | undefined => typeof value === 'string' && /^[0-9a-f-]{36}$/i.test(value) ? value : undefined
const rule = (value: unknown): AlertRule | undefined => {
  const data = object(value)
  if (data?.type === 'history_only') return { type: 'history_only' }
  if (data?.type === 'target_price' && typeof data.targetAmount === 'number' && Number.isFinite(data.targetAmount) && data.targetAmount > 0)
    return { type: 'target_price', targetAmount: data.targetAmount }
  if (data?.type === 'percentage_drop' && typeof data.percentageDrop === 'number' && Number.isFinite(data.percentageDrop) &&
    data.percentageDrop > 0 && data.percentageDrop < 100) return { type: 'percentage_drop', percentageDrop: data.percentageDrop }
  return undefined
}

export async function handleTrackingAction(path: string, raw: unknown, ownerId: string,
  repository: TrackingRepository, provider: ProductSearchProvider | undefined, signal: AbortSignal):
  Promise<{ status: number; payload: unknown }> {
  const data = object(raw)
  if (!data) throw new TrackingRequestError(400, 'Tracking request must contain an object.')
  if (path === '/api/tracking/list') return { status: 200, payload: { ok: true, items: await repository.list(ownerId) } }
  if (path === '/api/tracking/create') {
    const document = validateProductDocument(data.document), selectedRule = rule(data.rule)
    if (!document || !selectedRule || (data.mode !== 'same_retailer' && data.mode !== 'lowest_match'))
      throw new TrackingRequestError(400, 'Product tracking request is invalid.')
    const input: StartTrackingInput = { document, mode: data.mode, rule: selectedRule }
    try { return { status: 200, payload: { ok: true, item: await startTracking(ownerId, input, repository) } } }
    catch (error) {
      if (error instanceof Error && error.message.startsWith('A current price')) throw new TrackingRequestError(400, error.message)
      throw error
    }
  }
  if (path === '/api/tracking/events') {
    const events = (await repository.list(ownerId)).flatMap((item) => item.events)
      .filter((event) => event.status !== 'delivered').slice(0, 20)
    return { status: 200, payload: { ok: true, events } }
  }
  if (path === '/api/tracking/ack') {
    if (!Array.isArray(data.ids) || data.ids.length > 20 || data.ids.some((value) => !id(value)) || typeof data.success !== 'boolean')
      throw new TrackingRequestError(400, 'Alert delivery receipt is invalid.')
    const changed = await acknowledgeEvents(ownerId, data.ids as string[], repository, data.success)
    return { status: 200, payload: { ok: true, changed } }
  }
  const trackedId = id(data.id)
  if (!trackedId) throw new TrackingRequestError(400, 'Tracked product ID is invalid.')
  const existing = await repository.get(ownerId, trackedId)
  if (!existing) throw new TrackingRequestError(404, 'Tracked product was not found.')
  if (path === '/api/tracking/check') {
    if (existing.product.lastCheckedAt && Date.now() - existing.product.lastCheckedAt < 15 * 60 * 1000)
      throw new TrackingRequestError(429, 'This product was checked recently. Try again in 15 minutes.')
    const item = await checkTrackedProduct(ownerId, trackedId, repository, provider, signal)
    return { status: 200, payload: { ok: true, item } }
  }
  if (path === '/api/tracking/toggle') {
    if (typeof data.enabled !== 'boolean') throw new TrackingRequestError(400, 'Tracking state is invalid.')
    const item = await setTrackingEnabled(ownerId, trackedId, data.enabled, repository)
    return { status: 200, payload: { ok: true, item } }
  }
  if (path === '/api/tracking/delete') {
    if (data.deleteHistory !== true) throw new TrackingRequestError(400, 'Confirm deletion of tracking and history.')
    await repository.remove(ownerId, trackedId)
    return { status: 200, payload: { ok: true } }
  }
  throw new TrackingRequestError(404, 'Tracking endpoint not found.')
}
