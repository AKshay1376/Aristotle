import { observedCaptionKey } from '../src/youtube/observedCaptions'
import { getCloudClient } from '../src/cloud/client'
import { acknowledgePriceAlerts, pendingPriceAlerts, trackingRequest } from '../src/shopping/tracking/client'
import { ChromeAlertDeliveryProvider, notificationStorageKey } from './priceNotifications'
import { isTrustedPanelSender } from '../src/browser/messageSender'
import { safeListingUrl } from '../src/shopping/comparison/normalize'
import { installSidePanel } from './sidePanel'
import { installFloatingMessages } from './floatingWorkspace'
import { installAppearanceMessages } from './appearance'

installSidePanel()
installFloatingMessages()
installAppearanceMessages()

// Supabase sessions and local user data belong to extension pages, not content scripts.
chrome.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' }).catch((error: unknown) => {
  console.error('Aristotle could not restrict local storage access:', error)
})

// YouTube can add a proof token to its own caption request that is absent from
// captionTracks.baseUrl. Observe only completed YouTube timedtext requests.
chrome.webRequest.onCompleted.addListener((details) => {
  if (details.tabId < 0 || details.statusCode !== 200) return
  try {
    const url = new URL(details.url)
    const videoId = url.searchParams.get('v')
    if (url.protocol !== 'https:' ||
      (url.hostname !== 'youtube.com' && !url.hostname.endsWith('.youtube.com')) ||
      url.pathname !== '/api/timedtext' ||
      !videoId || !/^[\w-]{11}$/.test(videoId) ||
      !url.searchParams.get('pot')) return

    const initiator = details.initiator ? new URL(details.initiator) : undefined
    if (initiator && initiator.hostname !== 'youtube.com' && !initiator.hostname.endsWith('.youtube.com')) return

    const key = observedCaptionKey(details.tabId, videoId)
    void chrome.storage.session.get(key).then((stored) => {
      const previous = stored[key] as { url?: string; seenAt?: number } | undefined
      const previousToken = previous?.url ? new URL(previous.url).searchParams.get('pot') : undefined
      if (previousToken === url.searchParams.get('pot') && Date.now() - (previous?.seenAt ?? 0) < 60_000) return
      return chrome.storage.session.set({ [key]: { url: url.href, seenAt: Date.now() } })
    }).catch((error: unknown) => { if (import.meta.env?.DEV) console.debug('[Aristotle transcript] Caption request cache failed', error) })
  } catch { /* Ignore malformed requests. */ }
}, { urls: ['https://*.youtube.com/api/timedtext*'] })

const PRICE_ALARM = 'atreus-price-tracking'
const PRICE_DELIVERY_ALARM = 'atreus-price-delivery'
void chrome.alarms.create(PRICE_ALARM, { periodInMinutes: 60 })
let checkingPrices = false
async function deliverPendingEvents(userId?: string) {
  const pending = await pendingPriceAlerts(userId)
  const delivery = new ChromeAlertDeliveryProvider()
  for (const event of pending.events.slice(0, 10)) {
    try { await delivery.deliver(event); await acknowledgePriceAlerts([event.id], true, userId) }
    catch (error) {
      if (import.meta.env?.DEV) console.debug('[Aristotle tracking] Alert delivery failed:', error instanceof Error ? error.message : 'unknown error')
      await acknowledgePriceAlerts([event.id], false, userId).catch(() => {})
    }
  }
}
async function runPriceAlarm(checkDue = true) {
  if (checkingPrices) return
  checkingPrices = true
  try {
    const session = await getCloudClient()?.auth.getSession()
    const userId = session?.data.session?.user.id
    if (checkDue) {
      const result = await trackingRequest<{ scheduled: boolean }>('due', {}, userId)
      if (result.scheduled) await chrome.alarms.create(PRICE_DELIVERY_ALARM, { delayInMinutes: 2 })
    }
    await deliverPendingEvents(userId)
  } catch (error) {
    if (import.meta.env?.DEV) console.debug('[Aristotle tracking] Scheduled check deferred:', error instanceof Error ? error.message : 'unknown error')
  } finally { checkingPrices = false }
}
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === PRICE_ALARM) void runPriceAlarm()
  if (alarm.name === PRICE_DELIVERY_ALARM) void runPriceAlarm(false)
})
chrome.runtime.onMessage.addListener((message: unknown, sender) => {
  if (isTrustedPanelSender(sender, chrome.runtime.id) && message && typeof message === 'object' &&
    (message as { type?: string }).type === 'ATREUS_PRICE_ALERTS_READY')
    void runPriceAlarm(false)
})
chrome.notifications.onClicked.addListener((id) => {
  void chrome.storage.session.get(notificationStorageKey(id)).then(async (stored) => {
    const url = safeListingUrl(stored[notificationStorageKey(id)])
    if (!url) return
    await chrome.tabs.create({ url })
    await chrome.storage.session.remove(notificationStorageKey(id))
  }).catch(() => {})
})
