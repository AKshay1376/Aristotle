import { useEffect, useState } from 'react'
import type { CurrentPage } from '../lib/currentPage'
import type { ContentScriptNotice, ExtractPageRequest, ExtractPageResponse, PageContentState } from '../types/pageContent'

const unavailable: PageContentState = { status: 'unavailable' }
const loading: PageContentState = { status: 'loading' }

function isContentNotice(value: unknown): value is ContentScriptNotice {
  if (!value || typeof value !== 'object') return false
  const type = (value as { type?: unknown }).type
  return type === 'ATREUS_CONTENT_READY' || type === 'ATREUS_CONTENT_CHANGED'
}

async function requestContent(tabId: number): Promise<ExtractPageResponse> {
  const request: ExtractPageRequest = { type: 'ATREUS_EXTRACT_PAGE' }
  try {
    return await chrome.tabs.sendMessage(tabId, request) as ExtractPageResponse
  } catch {
    // Manifest scripts only attach on navigation; inject into tabs already open.
    await chrome.scripting.executeScript({ target: { tabId }, files: ['contentScript.js'] })
    return await chrome.tabs.sendMessage(tabId, request) as ExtractPageResponse
  }
}

export function usePageContent(page: CurrentPage): PageContentState {
  const [state, setState] = useState<PageContentState>(loading)

  useEffect(() => {
    if (page.status !== 'connected' || page.tabId === undefined || typeof chrome === 'undefined') {
      setState(unavailable)
      return
    }

    const tabId = page.tabId
    let disposed = false
    let requestId = 0
    let refreshTimer: ReturnType<typeof setTimeout> | undefined
    setState(loading)

    const refresh = async () => {
      const currentRequest = ++requestId
      try {
        const response = await requestContent(tabId)
        if (disposed || currentRequest !== requestId) return
        if (response?.ok && response.content.url === page.url) {
          setState({ status: 'ready', content: response.content })
        } else {
          setState(unavailable)
        }
      } catch {
        if (!disposed && currentRequest === requestId) setState(unavailable)
      }
    }

    const scheduleRefresh = (delay = 500) => {
      clearTimeout(refreshTimer)
      refreshTimer = setTimeout(() => void refresh(), delay)
    }

    const onNotice = (message: unknown, sender: chrome.runtime.MessageSender) => {
      if (sender.id === chrome.runtime.id && sender.tab?.id === tabId && isContentNotice(message)) {
        scheduleRefresh(message.type === 'ATREUS_CONTENT_READY' ? 0 : 500)
      }
    }
    const onUpdated = (updatedTabId: number, change: chrome.tabs.TabChangeInfo) => {
      if (updatedTabId !== tabId) return
      if (change.status === 'loading') {
        requestId++
        clearTimeout(refreshTimer)
        setState(loading)
      } else if (change.status === 'complete') {
        scheduleRefresh(0)
      }
    }

    chrome.runtime.onMessage.addListener(onNotice)
    chrome.tabs.onUpdated.addListener(onUpdated)
    void refresh()

    return () => {
      disposed = true
      requestId++
      clearTimeout(refreshTimer)
      chrome.runtime.onMessage.removeListener(onNotice)
      chrome.tabs.onUpdated.removeListener(onUpdated)
    }
  }, [page.status, page.tabId, page.url])

  return state
}
