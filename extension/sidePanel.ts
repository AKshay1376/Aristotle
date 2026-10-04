import { isSupportedWorkspaceUrl } from '../src/workspace/protocol'

export async function closeFallbackPanel(windowId: number) {
  const panel = chrome.sidePanel as typeof chrome.sidePanel & { close?: (options: { windowId: number }) => Promise<void> }
  // Chrome 141+; older supported Chrome versions keep the manual close control.
  if (panel.close) await panel.close({ windowId })
}
export function openFallbackPanel(tab?: chrome.tabs.Tab) {
  if (tab?.windowId === undefined) return
  void chrome.sidePanel.open({ windowId: tab.windowId }).catch((error: unknown) =>
    console.error('Aristotle could not open its side panel:', error))
}
export async function toggleWorkspace(tab?: chrome.tabs.Tab) {
  if (tab?.id === undefined || !isSupportedWorkspaceUrl(tab.url)) { openFallbackPanel(tab); return }
  const toggle = async () => {
    const result = await chrome.tabs.sendMessage(tab.id!, { type: 'ARISTOTLE_WORKSPACE_TOGGLE' }, { frameId: 0 })
    if (!result?.ok) throw new Error('No floating host available')
  }
  try {
    try { await toggle() } catch (error) {
      if (!(error instanceof Error) || !/Receiving end does not exist|Could not establish connection/.test(error.message)) throw error
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['contentScript.js'] })
      await toggle()
    }
    await chrome.action.setBadgeText({ tabId: tab.id, text: '' })
    await chrome.action.setTitle({ tabId: tab.id, title: 'Toggle Aristotle' })
  } catch (error) {
    console.error('[Aristotle workspace] Page injection unavailable; use the side-panel shortcut.', error)
    // Keep toolbar clicks dedicated to the floating workspace on supported pages.
    await chrome.action.setBadgeText({ tabId: tab.id, text: '!' })
    await chrome.action.setTitle({ tabId: tab.id, title: 'Floating workspace unavailable. Use Alt+Shift+A for the side panel.' })
    return false
  }
  return true
}
export async function openCommandPalette(tab?: chrome.tabs.Tab) {
  if (tab?.id === undefined || !isSupportedWorkspaceUrl(tab.url)) { openFallbackPanel(tab); return }
  const send = async () => {
    const result = await chrome.tabs.sendMessage(tab.id!, { type: 'ARISTOTLE_WORKSPACE_COMMAND_PALETTE' }, { frameId: 0 })
    if (!result?.ok) throw new Error('No floating host available')
  }
  try {
    try { await send() } catch (error) {
      if (!(error instanceof Error) || !/Receiving end does not exist|Could not establish connection/.test(error.message)) throw error
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['contentScript.js'] })
      await send()
    }
  } catch (error) { console.error('[Aristotle workspace] Command Palette shortcut failed', error) }
}
export function installSidePanel() {
  void chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false }).catch((error: unknown) => {
    console.error('Aristotle could not configure its side panel:', error)
  })
  chrome.action.onClicked.addListener((tab) => {
    void toggleWorkspace(tab).catch((error: unknown) => console.error('[Aristotle workspace] Toolbar failed', error))
  })
  chrome.commands.onCommand.addListener((command, tab) => {
    if (command === 'open-side-panel') {
      openFallbackPanel(tab)
    } else if (command === 'toggle-aristotle')
      void toggleWorkspace(tab).catch((error: unknown) => console.error('[Aristotle workspace] Shortcut failed', error))
    else if (command === 'open-command-palette')
      void openCommandPalette(tab).catch((error: unknown) => console.error('[Aristotle workspace] Palette shortcut failed', error))
  })
}
