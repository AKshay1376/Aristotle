import type { PriceSnapshot, TrackingRecord } from './types'

export interface HistoryStats {
  current: PriceSnapshot
  lowAll: number
  low30?: number
  high30?: number
  changePercent?: number
  count: number
  points: { at: number; amount: number; availability?: string }[]
}

export function historyStats(record: TrackingRecord, now = Date.now()): HistoryStats | undefined {
  const all = [...record.snapshots].filter((snapshot) => Number.isFinite(snapshot.amount) &&
    snapshot.currency === record.product.currency).sort((a, b) => a.capturedAt - b.capturedAt)
  const current = all.at(-1)
  if (!current) return undefined
  const recent = all.filter((snapshot) => snapshot.capturedAt >= now - 30 * 24 * 60 * 60 * 1000)
  const baseline = record.product.baselineAmount
  return { current,
    lowAll: Math.min(...all.map((item) => item.amount)),
    ...(recent.length ? { low30: Math.min(...recent.map((item) => item.amount)),
      high30: Math.max(...recent.map((item) => item.amount)) } : {}), count: all.length,
    ...(baseline && baseline > 0 ? { changePercent: Math.round(((current.amount - baseline) / baseline) * 1000) / 10 } : {}),
    points: all.slice(-60).map((item) => ({ at: item.capturedAt, amount: item.amount,
      ...(item.availability ? { availability: item.availability } : {}) })) }
}
