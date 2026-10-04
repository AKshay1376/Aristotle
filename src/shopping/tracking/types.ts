import type { ProductDocument } from '../types'
import type { MatchConfidence } from '../comparison/types'

export type TrackingMode = 'same_retailer' | 'lowest_match'
export type AlertRule =
  | { type: 'target_price'; targetAmount: number }
  | { type: 'percentage_drop'; percentageDrop: number }
  | { type: 'history_only' }
export type CheckStatus = 'never' | 'ok' | 'no_match' | 'provider_error' | 'currency_mismatch' | 'out_of_stock'

export interface TrackedProduct {
  id: string
  ownerId: string
  sourceProductId: string
  document: ProductDocument
  mode: TrackingMode
  trackingEnabled: boolean
  baselineAmount?: number
  currency?: string
  createdAt: number
  updatedAt: number
  lastCheckedAt?: number
  nextCheckAt?: number
  lastCheckStatus: CheckStatus
  lastCheckError?: string
}
export interface PriceSnapshot {
  id: string
  ownerId: string
  trackedProductId: string
  retailer: string
  listingUrl: string
  amount: number
  currency: string
  originalAmount?: number
  availability?: string
  seller?: string
  matchConfidence: MatchConfidence | 'source'
  capturedAt: number
}
export interface PriceAlert {
  id: string
  ownerId: string
  trackedProductId: string
  rule: AlertRule
  enabled: boolean
  conditionMet: boolean
  lastTriggeredAt?: number
  createdAt: number
  updatedAt: number
}
export interface AlertEvent {
  id: string
  ownerId: string
  alertId: string
  trackedProductId: string
  title: string
  listingUrl: string
  previousPrice?: number
  currentPrice: number
  currency: string
  triggeredAt: number
  deliveredAt?: number
  status: 'pending' | 'delivered' | 'failed'
}
export interface TrackingRecord {
  product: TrackedProduct
  snapshots: PriceSnapshot[]
  alerts: PriceAlert[]
  events: AlertEvent[]
}
export interface StartTrackingInput {
  document: ProductDocument
  mode: TrackingMode
  rule: AlertRule
}
