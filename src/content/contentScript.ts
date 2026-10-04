import { extractPageContent } from './extractPageContent'
import { createExtensionContextGuard } from './extensionContext'
import { createExtractionCache } from './extractionCache'
import { isTrustedPanelSender } from '../browser/messageSender'
import type { ContentScriptNotice, ExtractPageRequest, ExtractPageResponse } from '../types/pageContent'
import { isAristotleMutation, isAristotleNode } from './uiIsolation'
import { mountFloatingWorkspace, type FloatingWorkspace } from '../workspace/mountFloatingWorkspace'
import { isSupportedWorkspaceUrl, isWorkerSender } from '../workspace/protocol'
import { APPEARANCE_NOTICE, validateAppearance } from '../appearance/themes'
import { extractAppView, type ExtractAppRequest, type ExtractAppResponse } from '../skills/documents'

// A programmatic fallback may inject this file into an already open tab.
;(() => {
  const scope = globalThis as typeof globalThis & {
    __aristotleContentScriptInstance?: { isValid(): boolean; cleanup(): void }
  }
  const previous = scope.__aristotleContentScriptInstance
  if (previous?.isValid()) return
  previous?.cleanup()
  // An old content script cannot remove its DOM after extension reload. Remove
  // only our own recognizable host before mounting the new extension context.
  const stale = document.getElementById?.('aristotle-floating-root')
  if (stale && (stale.dataset.owner === 'aristotle-floating-workspace' ||
    Array.from(stale.shadowRoot?.children ?? []).some(child => child.className === 'launcher'))) stale.remove()

  let changeTimer: ReturnType<typeof setTimeout> | undefined
  let observer: MutationObserver | undefined
  let removeRuntimeListener: (() => void) | undefined
  let removeChangeListener: (() => void) | undefined
  let removeContextListeners: (() => void) | undefined
  let workspace: FloatingWorkspace | undefined
  let cleaned = false
  const cleanup = () => {
    if (cleaned) return
    cleaned = true
    clearTimeout(changeTimer)
    changeTimer = undefined
    observer?.disconnect()
    workspace?.destroy()
    removeContextListeners?.()
    removeChangeListener?.()
    try { removeRuntimeListener?.() } catch (error) {
      if (!guard.handleError(error)) throw error
    }
    if (scope.__aristotleContentScriptInstance === instance) delete scope.__aristotleContentScriptInstance
  }
  const guard = createExtensionContextGuard(chrome.runtime, cleanup)
  const instance = { isValid: () => guard.isValid(), cleanup }
  scope.__aristotleContentScriptInstance = instance
  if (!guard.isValid()) return
  if (typeof window !== 'undefined' && window.top === window && isSupportedWorkspaceUrl(location.href))
    workspace = mountFloatingWorkspace(guard)
  const extractionCache = createExtractionCache(extractPageContent)

  const onMessage = (message: unknown, sender: chrome.runtime.MessageSender,
    sendResponse: (response?: unknown) => void) => {
    if (!guard.isValid()) return
    const reply = (response: unknown) => guard.run(() => sendResponse(response))
    if (message && typeof message === 'object' && isWorkerSender(sender)) {
      const item = message as Record<string, unknown>
      if (item.type === APPEARANCE_NOTICE) {
        const preference = Object.keys(item).length === 2 && validateAppearance(item.preference)
        if (preference) workspace?.updateAppearance(preference)
        reply({ ok: Boolean(preference && workspace) }); return
      }
      const { type, ticket } = message as { type?: unknown; ticket?: unknown }
      if (type === 'ARISTOTLE_WORKSPACE_TOGGLE') { workspace?.toggle(); reply({ ok: Boolean(workspace) }); return }
      if (type === 'ARISTOTLE_WORKSPACE_COMMAND_PALETTE') { workspace?.openPalette(); reply({ ok: Boolean(workspace) }); return }
      if (type === 'ARISTOTLE_WORKSPACE_HIDE') { workspace?.hide(); reply({ ok: Boolean(workspace) }); return }
      if (workspace?.acceptsTicket(ticket)) {
        if (type === 'ARISTOTLE_WORKSPACE_STATUS') { reply({ mode: ['expanded', 'maximized'].includes(workspace.state().displayMode) ? 'expanded' : 'compact' }); return }
        if (type === 'ARISTOTLE_WORKSPACE_READY') { workspace.frameReady(ticket); reply({ ok: true }); return }
        if (type === 'ARISTOTLE_WORKSPACE_MINIMIZE') { workspace.minimize(); reply({ ok: true }); return }
        if (type === 'ARISTOTLE_WORKSPACE_EXPAND') { workspace.expand(); reply({ ok: true }); return }
      }
    }
    if (!isTrustedPanelSender(sender, chrome.runtime.id)) return
    if (message && typeof message === 'object' && (message as ExtractAppRequest).type === 'ARISTOTLE_EXTRACT_APP_VIEW') {
      const pageType = (message as ExtractAppRequest).pageType
      const result: ExtractAppResponse = typeof pageType === 'string' ? (() => {
        try {
          const document = extractAppView(pageType)
          return document ? { ok: true, document } : { ok: false, error: 'Aristotle could not reliably read this view.' }
        } catch { return { ok: false, error: 'Aristotle could not reliably read this view.' } }
      })() : { ok: false, error: 'Aristotle could not reliably read this view.' }
      reply(result)
      return
    }
    if (!message || typeof message !== 'object' || (message as ExtractPageRequest).type !== 'ATREUS_EXTRACT_PAGE') return
    let response: ExtractPageResponse
    try {
      response = { ok: true, content: extractionCache.read(location.href, document.title) }
    } catch {
      response = { ok: false, error: 'Page content could not be read.' }
    }
    try {
      sendResponse(response)
    } catch (error) {
      if (!guard.handleError(error)) throw error
    }
  }
  try {
    chrome.runtime.onMessage.addListener(onMessage)
    removeRuntimeListener = () => chrome.runtime.onMessage.removeListener(onMessage)
  } catch (error) {
    if (guard.handleError(error)) return
    throw error
  }

  const notify = (type: ContentScriptNotice['type']) => {
    if (!guard.isValid()) return
    void guard.sendMessage({ type } satisfies ContentScriptNotice).catch((error: unknown) => {
      console.error('[Aristotle] Content notification failed.')
      if (import.meta.env?.DEV) console.debug(error)
    })
  }

  notify('ATREUS_CONTENT_READY')
  if (!guard.isValid()) return
  if (typeof window !== 'undefined' && window.top === window) {
    // Event-driven validity probes: no repeating runtime or DOM polling.
    // Returning from chrome://extensions and interacting with an old tab removes
    // its invalid shell before it can send another extension message.
    const checkContext = () => { guard.isValid() }
    const events = ['focus', 'pageshow', 'pointerdown', 'keydown'] as const
    for (const event of events) window.addEventListener(event, checkContext, true)
    document.addEventListener('visibilitychange', checkContext)
    removeContextListeners = () => {
      for (const event of events) window.removeEventListener(event, checkContext, true)
      document.removeEventListener('visibilitychange', checkContext)
    }
  }

  let pendingSince = 0
  let lastSignature = ''
  let lastUrl = location.href
  // Player controls and excluded chrome mutate frequently without changing readable source content.
  const ignoredMutation = 'script,style,noscript,svg,nav,footer,header,[aria-hidden="true"],ytd-player,#movie_player,.html5-video-player'
  const meaningfulMutation = (records: MutationRecord[]) => !records?.length || records.some((record) => {
    if (isAristotleMutation(record)) return false
    const target = record.target
    const element = (target.nodeType === 1 ? target : target.parentElement) as Element | null
    return !element?.closest?.(ignoredMutation)
  })
  const signature = () => {
    if (location.hostname === 'mail.google.com' || location.hostname === 'github.com')
      return `${location.href}|${document.title}`
    const root = document.querySelector('main') || document.querySelector('article') || document.body
    const text = root?.textContent || ''
    const selected = [...document.querySelectorAll('select option:checked, [aria-pressed="true"], [aria-selected="true"]')]
      .filter((node) => !isAristotleNode(node))
      .slice(0, 30).map((node) => `${node.getAttribute('value') ?? ''}:${node.textContent?.trim().slice(0, 80) ?? ''}`).join('|')
    return `${location.href}|${document.title}|${text.length}|${text.slice(0, 1_000)}|${selected}`
  }
  lastSignature = signature()
  observer = new MutationObserver((records) => {
    if (!guard.isValid()) return
    if (location.href !== lastUrl) workspace?.sourceChanged()
    if (location.href === lastUrl && !meaningfulMutation(records)) return
    extractionCache.invalidate()
    if (!pendingSince) pendingSince = Date.now()
    clearTimeout(changeTimer)
    const maxWait = Math.max(0, 4_000 - (Date.now() - pendingSince))
    changeTimer = setTimeout(() => {
      if (!guard.isValid()) return
      pendingSince = 0
      const nextSignature = signature()
      lastUrl = location.href
      if (nextSignature !== lastSignature) {
        lastSignature = nextSignature
        notify('ATREUS_CONTENT_CHANGED')
      }
    }, Math.min(900, maxWait))
  })

  observer.observe(document.documentElement, {
    childList: true,
    characterData: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['content', 'href', 'lang', 'aria-pressed', 'aria-selected', 'selected', 'value'],
  })
  const onChange = (event: Event) => {
    if (!guard.isValid()) return
    workspace?.sourceChanged()
    if (isAristotleNode(event.target as Node | null)) return
    extractionCache.invalidate()
    const nextSignature = signature()
    if (nextSignature !== lastSignature) { lastSignature = nextSignature; notify('ATREUS_CONTENT_CHANGED') }
  }
  document.addEventListener('change', onChange, true)
  removeChangeListener = () => document.removeEventListener('change', onChange, true)
})()
