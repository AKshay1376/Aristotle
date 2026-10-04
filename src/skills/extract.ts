import type { AskSource } from '../ask/types'
import type { DetectedApp } from './detect'
import type { ExtractAppRequest, ExtractAppResponse } from './documents'

/** Called only after the user confirms a Gmail or GitHub skill. */
export async function requestAppSource(tabId: number | undefined, detected: DetectedApp, expectedUrl: string): Promise<Extract<AskSource, { kind: 'webpage' }>> {
  if (tabId === undefined || !['gmail','github'].includes(detected.app))
    throw new Error('Aristotle could not reliably read this view.')
  const request: ExtractAppRequest = { type: 'ARISTOTLE_EXTRACT_APP_VIEW', pageType: detected.pageType }
  let response: ExtractAppResponse
  try {
    response = await chrome.tabs.sendMessage(tabId, request) as ExtractAppResponse
  } catch {
    try {
      await chrome.scripting.executeScript({ target: { tabId }, files: ['contentScript.js'] })
      response = await chrome.tabs.sendMessage(tabId, request) as ExtractAppResponse
    } catch { throw new Error('Aristotle could not reliably read this view.') }
  }
  if (!response?.ok || response.document.pageType !== detected.pageType || response.document.url !== expectedUrl ||
    !response.document.text.trim() || response.document.text.length > 30_000)
    throw new Error('Aristotle could not reliably read this view.')
  return { kind: 'webpage', url: expectedUrl, title: response.document.title || detected.label,
    description: `Visible ${detected.label} content; partial view only.`, mainText: response.document.text,
    headings: [], metadata: { 'aristotle:app': detected.app, 'aristotle:view': detected.pageType,
      'aristotle:scope': 'visible content from explicit action' } }
}
