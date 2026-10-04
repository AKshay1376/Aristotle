import type { PriceSnapshot } from '../../../src/shopping/tracking/types'

export const SNAPSHOT_HEARTBEAT_MS = 24 * 60 * 60 * 1000
export function shouldInsertSnapshot(previous: PriceSnapshot | undefined, next: PriceSnapshot): boolean {
  if (!previous) return true
  return previous.amount !== next.amount || previous.currency !== next.currency ||
    previous.availability !== next.availability || previous.seller !== next.seller ||
    previous.retailer !== next.retailer || previous.listingUrl !== next.listingUrl ||
    previous.originalAmount !== next.originalAmount ||
    next.capturedAt - previous.capturedAt >= SNAPSHOT_HEARTBEAT_MS
}
