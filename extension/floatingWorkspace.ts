import { frameTicket, isSupportedWorkspaceUrl, validTicket, WORKSPACE_PREFIX } from '../src/workspace/protocol'
import { isActiveWorkspaceLayout } from '../src/workspace/layout'
import { readWorkspacePreference, saveWorkspacePreference } from './workspacePreferences'
import { sameSelectionPage, validateSelectionCommand } from '../src/selection/types'
import { readAppearancePreference } from './appearance'

interface Binding { ticket: string; documentId: string; frameId?: number; frameDocumentId?: string }
const bindingKey = (id: number) => `aristotle_workspace_host:${id}`
const pending = new Map<number, Promise<Binding>>()
const trustedHost = (sender: chrome.runtime.MessageSender) => sender.id === chrome.runtime.id &&
  sender.frameId === 0 && sender.tab?.id !== undefined && Boolean(sender.documentId) &&
  isSupportedWorkspaceUrl(sender.url)
async function bindingFor(sender: chrome.runtime.MessageSender): Promise<Binding | undefined> {
  if (!trustedHost(sender)) return
  const id = sender.tab!.id!
  const key = bindingKey(id)
  // Serialize initialization so concurrent toolbar / bootstrap messages share one ticket.
  if (pending.has(id)) await pending.get(id)
  const operation = (async () => {
    const old = (await chrome.storage.session.get(key))[key] as Binding | undefined
    const next: Binding = old && old.documentId === sender.documentId ? old :
      { ticket: crypto.randomUUID(), documentId: sender.documentId! }
    if (next !== old) await chrome.storage.session.set({ [key]: next })
    return next
  })()
  pending.set(id, operation)
  try { return await operation } finally { if (pending.get(id) === operation) pending.delete(id) }
}
async function readBinding(sender: chrome.runtime.MessageSender): Promise<Binding | undefined> {
  const id = sender.tab?.id
  if (sender.id !== chrome.runtime.id || id === undefined) return
  return (await chrome.storage.session.get(bindingKey(id)))[bindingKey(id)] as Binding | undefined
}

export function installFloatingMessages() {
  chrome.runtime.onMessage.addListener((message: unknown, sender, reply) => {
    if (!message || typeof message !== 'object' || Array.isArray(message)) return
    const item = message as Record<string, unknown>
    if (typeof item.type !== 'string' || !item.type.startsWith(WORKSPACE_PREFIX)) return
    // The synchronous fallback path preserves Chrome's user gesture.
    if (item.type === 'ARISTOTLE_WORKSPACE_PANEL') {
      if (!trustedHost(sender) || Object.keys(item).length !== 1) return
      void chrome.sidePanel.open({ windowId: sender.tab!.windowId }).then(() => reply({ ok: true }))
        .catch((error: unknown) => { console.error('[Aristotle workspace] Side panel failed', error); reply({ ok: false }) })
      return true
    }
    const run = async () => {
      if (item.type === 'ARISTOTLE_WORKSPACE_HELLO' && Object.keys(item).length === 1) {
        const binding = await bindingFor(sender)
        return binding ? { ok: true, ticket: binding.ticket, layout: await readWorkspacePreference(), appearance: await readAppearancePreference() } : { ok: false }
      }
      if (item.type === 'ARISTOTLE_WORKSPACE_SAVE' && Object.keys(item).length === 3 &&
        validTicket(item.ticket) && isActiveWorkspaceLayout(item.layout)) {
        const binding = await readBinding(sender)
        if (!trustedHost(sender) || !binding || binding.documentId !== sender.documentId || binding.ticket !== item.ticket) return { ok: false }
        await saveWorkspacePreference(item.layout)
        // Only harmless presentation state crosses the host/frame boundary.
        await chrome.runtime.sendMessage({ type: 'ARISTOTLE_WORKSPACE_MODE', ticket: binding.ticket,
          mode: item.layout.displayMode === 'expanded' ? 'expanded' : 'compact' }).catch((error: unknown) => {
            if (import.meta.env?.DEV) console.debug('[Aristotle workspace] Mode notice failed', error)
          })
        return { ok: true }
      }
      if (item.type === 'ARISTOTLE_WORKSPACE_SELECTION' || item.type === 'ARISTOTLE_WORKSPACE_SELECTION_CLEAR') {
        const binding = await readBinding(sender)
        const clear = item.type === 'ARISTOTLE_WORKSPACE_SELECTION_CLEAR'
        if (!trustedHost(sender) || !binding || binding.documentId !== sender.documentId || binding.ticket !== item.ticket ||
          !binding.frameId || !binding.frameDocumentId || Object.keys(item).length !== (clear ? 3 : 4) ||
          !Number.isSafeInteger(item.sequence) || Number(item.sequence) <= 0) return { ok: false }
        const command = clear ? undefined : validateSelectionCommand(item.command)
        const tab = await chrome.tabs.get(sender.tab!.id!)
        if (!clear && (!command || !sameSelectionPage(command.context.pageUrl ?? command.context.url, tab.url ?? ''))) return { ok: false }
        // Address only the authorized private frame/document. Never broadcast selected text.
        const result = await chrome.tabs.sendMessage(sender.tab!.id!, { type: item.type, ticket: binding.ticket, sequence: item.sequence,
          ...(command ? { command } : {}) }, { documentId: binding.frameDocumentId })
        return { ok: result?.ok === true }
      }
      if (item.type === 'ARISTOTLE_WORKSPACE_PALETTE_REQUEST' && Object.keys(item).length === 2 && validTicket(item.ticket)) {
        const binding = await readBinding(sender)
        if (!trustedHost(sender) || !binding || binding.documentId !== sender.documentId ||
          binding.ticket !== item.ticket || !binding.frameDocumentId) return { ok: false }
        await chrome.tabs.sendMessage(sender.tab!.id!, { type: 'ARISTOTLE_WORKSPACE_PALETTE_OPEN', ticket: binding.ticket },
          { documentId: binding.frameDocumentId })
        return { ok: true }
      }
      if (item.type === 'ARISTOTLE_WORKSPACE_FRAME' && Object.keys(item).length === 1) {
        const ticket = frameTicket(sender.url, chrome.runtime.id)
        const binding = await readBinding(sender)
        if (!ticket || !binding || binding.ticket !== ticket || !sender.documentId ||
          (sender.origin !== undefined && sender.origin !== `chrome-extension://${chrome.runtime.id}`) ||
          !sender.frameId || (binding.frameId !== undefined && binding.frameId !== sender.frameId)) return { ok: false }
        binding.frameId = sender.frameId; binding.frameDocumentId = sender.documentId
        await chrome.storage.session.set({ [bindingKey(sender.tab!.id!)]: binding })
        const state = await chrome.tabs.sendMessage(sender.tab!.id!, { type: 'ARISTOTLE_WORKSPACE_STATUS', ticket }, { frameId: 0 })
        if (state?.mode !== 'compact' && state?.mode !== 'expanded') return { ok: false }
        return { ok: true, tabId: sender.tab!.id!, mode: state.mode }
      }
      if ((item.type === 'ARISTOTLE_WORKSPACE_MINIMIZE' || item.type === 'ARISTOTLE_WORKSPACE_READY' ||
        item.type === 'ARISTOTLE_WORKSPACE_CLOSE' || item.type === 'ARISTOTLE_WORKSPACE_EXPAND_REQUEST') && Object.keys(item).length === 1) {
        const ticket = frameTicket(sender.url, chrome.runtime.id), binding = await readBinding(sender)
        if (!ticket || binding?.ticket !== ticket || binding.frameDocumentId !== sender.documentId ||
          (sender.origin !== undefined && sender.origin !== `chrome-extension://${chrome.runtime.id}`)) return { ok: false }
        const hostType = item.type === 'ARISTOTLE_WORKSPACE_CLOSE' ? 'ARISTOTLE_WORKSPACE_HIDE' :
          item.type === 'ARISTOTLE_WORKSPACE_EXPAND_REQUEST' ? 'ARISTOTLE_WORKSPACE_EXPAND' : item.type
        await chrome.tabs.sendMessage(sender.tab!.id!, { type: hostType, ticket }, { frameId: 0 })
        return { ok: true }
      }
      return { ok: false }
    }
    void run().then(reply).catch((error: unknown) => {
      console.error('[Aristotle workspace] Runtime operation failed', error)
      reply({ ok: false })
    })
    return true
  })
  chrome.tabs.onRemoved.addListener((id) => {
    void chrome.storage.session.remove(bindingKey(id)).catch((error: unknown) => {
      if (import.meta.env?.DEV) console.debug('[Aristotle workspace] Binding cleanup failed', error)
    })
  })
}
