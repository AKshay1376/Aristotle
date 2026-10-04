import type { AlertEvent, PriceAlert, PriceSnapshot, TrackedProduct } from '../../../src/shopping/tracking/types'

export function alertCondition(alert: PriceAlert, product: TrackedProduct, amount: number): boolean {
  if (!alert.enabled || !product.trackingEnabled) return false
  if (alert.rule.type === 'target_price') return amount <= alert.rule.targetAmount
  if (alert.rule.type === 'percentage_drop') {
    const baseline = product.baselineAmount
    return Boolean(baseline && baseline > 0 && (baseline - amount) / baseline * 100 >= alert.rule.percentageDrop)
  }
  return false
}

export function evaluateAlerts(product: TrackedProduct, alerts: PriceAlert[], current: PriceSnapshot,
  previous?: PriceSnapshot, now = Date.now()): { alerts: PriceAlert[]; events: AlertEvent[] } {
  const events: AlertEvent[] = []
  const updated = alerts.map((alert) => {
    const met = alertCondition(alert, product, current.amount)
    if (met && !alert.conditionMet) {
      events.push({ id: crypto.randomUUID(), ownerId: product.ownerId, alertId: alert.id,
        trackedProductId: product.id, title: product.document.title, listingUrl: current.listingUrl,
        ...(previous ? { previousPrice: previous.amount } : {}), currentPrice: current.amount,
        currency: current.currency, triggeredAt: now, status: 'pending' })
    }
    return { ...alert, conditionMet: met, ...(met && !alert.conditionMet ? { lastTriggeredAt: now } : {}),
      ...(met !== alert.conditionMet ? { updatedAt: now } : {}) }
  })
  return { alerts: updated, events }
}
