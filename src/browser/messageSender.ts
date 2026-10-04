// Privileged messages come from packaged extension UI, never from a webpage
// or another extension context such as a content script.
import { frameTicket } from '../workspace/protocol'
export function isTrustedPanelSender(sender: { id?: string; url?: string; origin?: string } | undefined,
  extensionId: string): boolean {
  if (!extensionId || sender?.id !== extensionId || !sender.url) return false
  if (sender.origin !== undefined && sender.origin !== `chrome-extension://${extensionId}`) return false
  try {
    const url = new URL(sender.url)
    return url.protocol === 'chrome-extension:' && url.hostname === extensionId &&
      (url.pathname === '/index.html' || Boolean(frameTicket(sender.url, extensionId)))
  } catch { return false }
}
