import type { AlertEvent } from '../src/shopping/tracking/types'
import { safeListingUrl } from '../src/shopping/comparison/normalize'

export interface AlertDeliveryProvider { deliver(event: AlertEvent): Promise<void> }
export const notificationStorageKey = (id: string) => `atreus_price_alert_url_${id}`
export const deliveryMarkerKey = (id: string) => `atreus_price_alert_delivered_${id}`
export function notificationPayload(event: AlertEvent) {
  const before = event.previousPrice === undefined ? '' : `${event.currency} ${event.previousPrice.toLocaleString()} → `
  return { title: 'Aristotle Price Alert',
    message: `${event.title}\n${before}${event.currency} ${event.currentPrice.toLocaleString()}\nTarget reached.` }
}

export class ChromeAlertDeliveryProvider implements AlertDeliveryProvider {
  async deliver(event: AlertEvent): Promise<void> {
    if ((await chrome.storage.local.get(deliveryMarkerKey(event.id)))[deliveryMarkerKey(event.id)]) return
    const url = safeListingUrl(event.listingUrl)
    if (!url) throw new Error('Alert listing URL is invalid.')
    const payload = notificationPayload(event)
    await chrome.storage.session.set({ [notificationStorageKey(event.id)]: url })
    await chrome.notifications.create(event.id, { type: 'basic', iconUrl: chrome.runtime.getURL('icon128.png'),
      title: payload.title, message: payload.message, priority: 1 })
    await chrome.storage.local.set({ [deliveryMarkerKey(event.id)]: Date.now() })
  }
}
