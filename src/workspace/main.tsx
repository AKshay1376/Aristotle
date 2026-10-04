import React, { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import App from '../App'
import styles from '../styles.css?inline'
import './frame.css'
import { frameTicket, isWorkerSender, type FrameBootstrap } from './protocol'
import type { WorkspaceMode } from './layout'
import { validateSelectionCommand, type SelectionCommand } from '../selection/types'
import { connectExtensionAppearance } from '../appearance/connect'

async function bootstrap() {
  const ticket = frameTicket(location.href, chrome.runtime.id)
  if (!ticket) return
  const host = document.getElementById('root')!
  const shadow = host.attachShadow({ mode: 'open' })
  const sheet = new CSSStyleSheet()
  sheet.replaceSync(styles + `
    :host { display: block; width: 100%; height: 100%; color-scheme: dark; }
    #workspace-app, #workspace-portals { width: 100%; min-width: 0; }
    #workspace-app { height: 100%; }
    .app-shell { height: 100%; min-height: 0; border: 0; border-radius: 0; box-shadow: none; }
    [hidden] { display: none !important; }
  `)
  shadow.adoptedStyleSheets = [sheet]
  const container = document.createElement('div'); container.id = 'workspace-app'
  const portals = document.createElement('div'); portals.id = 'workspace-portals'
  shadow.append(container, portals)
  // No React, auth, storage, or knowledge hooks mount before worker authorization.
  const initial = await chrome.runtime.sendMessage({ type: 'ARISTOTLE_WORKSPACE_FRAME' }) as FrameBootstrap
  if (!initial?.ok || !Number.isSafeInteger(initial.tabId)) return
  connectExtensionAppearance(shadow)
  function FloatingApp() {
    const [mode, setMode] = useState<WorkspaceMode>(initial.ok ? initial.mode : 'compact')
    const [command, setCommand] = useState<SelectionCommand | null>()
    const [paletteRequest, setPaletteRequest] = useState(0)
    const selectionSequence = useRef(0)
    useEffect(() => {
      const receive = (message: unknown, sender: chrome.runtime.MessageSender, reply: (value: unknown) => void) => {
        if (!isWorkerSender(sender) || !message || typeof message !== 'object') return
        const value = message as Record<string, unknown>
        if (value.type === 'ARISTOTLE_WORKSPACE_MODE' && value.ticket === ticket &&
          (value.mode === 'compact' || value.mode === 'expanded')) setMode(value.mode)
        if (value.ticket !== ticket) return
        if (value.type === 'ARISTOTLE_WORKSPACE_PALETTE_OPEN') setPaletteRequest(value => value + 1)
        if (value.type === 'ARISTOTLE_WORKSPACE_SELECTION' || value.type === 'ARISTOTLE_WORKSPACE_SELECTION_CLEAR') {
          if (!Number.isSafeInteger(value.sequence) || Number(value.sequence) <= selectionSequence.current) { reply({ ok: false }); return }
          selectionSequence.current = Number(value.sequence)
        }
        if (value.type === 'ARISTOTLE_WORKSPACE_SELECTION_CLEAR') { setCommand(null); reply({ ok: true }) }
        if (value.type === 'ARISTOTLE_WORKSPACE_SELECTION') {
          const next = validateSelectionCommand(value.command)
          if (next) { setCommand(next); reply({ ok: true }) }
          else reply({ ok: false })
        }
      }
      chrome.runtime.onMessage.addListener(receive)
      void chrome.runtime.sendMessage({ type: 'ARISTOTLE_WORKSPACE_READY' }).catch((error: unknown) =>
        console.error('[Aristotle workspace] Ready notice failed', error))
      return () => chrome.runtime.onMessage.removeListener(receive)
    }, [])
    return <App hostTabId={initial.ok ? initial.tabId : undefined} workspaceMode={mode}
      selectionCommand={command} paletteRequest={paletteRequest} />
  }
  shadow.addEventListener('keydown', (rawEvent) => {
    const event = rawEvent as KeyboardEvent
    if (event.key !== 'Escape' || event.defaultPrevented) return
    const target = event.target as Element | null
    // Native dropdowns consume Escape themselves; controlled menus handle it in React.
    if (target?.closest('select, [role=menu], [role=listbox]')) return
    event.preventDefault()
    void chrome.runtime.sendMessage({ type: 'ARISTOTLE_WORKSPACE_MINIMIZE' }).catch((error: unknown) =>
      console.error('[Aristotle workspace] Minimize failed', error))
  })
  createRoot(container).render(<React.StrictMode><FloatingApp /></React.StrictMode>)
}
void bootstrap().catch((error: unknown) => console.error('[Aristotle workspace] Frame initialization failed', error))
