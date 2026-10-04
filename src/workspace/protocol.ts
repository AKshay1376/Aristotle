import type { LegacyWorkspaceLayout, PriorWorkspaceLayout, WorkspaceLayout, WorkspaceMode } from './layout'
import type { AppearancePreference } from '../appearance/themes'
export const FLOATING_ROOT_ID = 'aristotle-floating-root'
export const WORKSPACE_PREFIX = 'ARISTOTLE_WORKSPACE_'
export const validTicket = (value: unknown): value is string =>
  typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
export function isSupportedWorkspaceUrl(value?: string): boolean {
  try {
    const url = new URL(value ?? '')
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password &&
      url.hostname !== 'chromewebstore.google.com' &&
      !(url.hostname === 'chrome.google.com' && /^\/webstore(?:\/|$)/.test(url.pathname))
  } catch { return false }
}
export function frameTicket(value?: string, extensionId?: string): string | undefined {
  try {
    const url = new URL(value ?? '')
    if (url.protocol !== 'chrome-extension:' || url.hostname !== extensionId || url.pathname !== '/floating.html' ||
      url.hash || [...url.searchParams.keys()].join() !== 'ticket') return
    const ticket = url.searchParams.get('ticket')
    return validTicket(ticket) ? ticket : undefined
  } catch { return }
}
export function isWorkerSender(sender: chrome.runtime.MessageSender): boolean {
  return sender.id === chrome.runtime.id && !sender.tab &&
    (!sender.url || sender.url === `chrome-extension://${chrome.runtime.id}/background.js`)
}
export type HostBootstrap = { ok: true; ticket: string; layout?: WorkspaceLayout | PriorWorkspaceLayout | LegacyWorkspaceLayout; appearance?: AppearancePreference } | { ok: false }
export type FrameBootstrap = { ok: true; tabId: number; mode: WorkspaceMode } | { ok: false }
