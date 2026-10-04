import { useEffect, useState } from 'react'
import { classifyPage, pageFromTab, unavailablePage, type CurrentPage } from '../lib/currentPage'
import { isArticlePage, type ArticleSignals } from '../article/detection'

const loadingPage: CurrentPage = {
  ...unavailablePage,
  title: 'Detecting page…',
  status: 'loading',
}

// This function runs in the active tab. Keep its dependencies self-contained.
function hasArticleSignals() {
  const articles = [...document.querySelectorAll('article')].filter((node) => !node.closest('#aristotle-floating-root, #aristotle-root'))
  const article = articles.sort((a, b) => (b.textContent?.length ?? 0) - (a.textContent?.length ?? 0))[0]
  const main = [...document.querySelectorAll('main, [role="main"]')]
    .find((node) => !node.closest('#aristotle-floating-root, #aristotle-root')) || article || document.body
  const hasSchemaType = (value: unknown, depth = 0): boolean => {
    if (depth > 6 || !value || typeof value !== 'object') return false
    if (Array.isArray(value)) return value.some((item) => hasSchemaType(item, depth + 1))
    const item = value as Record<string, unknown>
    const types = Array.isArray(item['@type']) ? item['@type'] : [item['@type']]
    if (types.some((type) => type === 'Article' || type === 'NewsArticle' || type === 'BlogPosting')) return true
    return hasSchemaType(item['@graph'], depth + 1) || hasSchemaType(item.mainEntity, depth + 1)
  }
  const schemas = [...document.querySelectorAll('script[type="application/ld+json"]')].slice(0, 12).some((node) => {
    try { return hasSchemaType(JSON.parse(node.textContent || '')) } catch { return false }
  })
  return {
    articleChars: article?.textContent?.trim().length ?? 0,
    articleParagraphs: article?.querySelectorAll('p').length ?? 0,
    mainChars: main?.textContent?.trim().length ?? 0,
    mainParagraphs: main?.querySelectorAll('p').length ?? 0,
    mainHeadings: main?.querySelectorAll('h1,h2,h3').length ?? 0,
    ogArticle: /^article(?:\.|$)/i.test(document.querySelector<HTMLMetaElement>('meta[property="og:type"]')?.content ?? ''),
    schemaArticle: schemas,
    publicationMetadata: Boolean(document.querySelector('meta[property="article:published_time"], meta[name="author"], time[datetime]')),
  }
}

export function useCurrentPage(hostTabId?: number): CurrentPage {
  const [page, setPage] = useState<CurrentPage>(loadingPage)

  useEffect(() => {
    if (typeof chrome === 'undefined' || !chrome.tabs) {
      setPage(unavailablePage)
      return
    }

    let windowId: number | undefined
    let requestId = 0
    let disposed = false

    const refresh = async () => {
      const currentRequest = ++requestId
      if (hostTabId === undefined && windowId === undefined) return

      try {
        const tab = hostTabId === undefined
          ? (await chrome.tabs.query({ active: true, windowId }))[0] : await chrome.tabs.get(hostTabId)
        if (disposed || currentRequest !== requestId) return
        if (!tab) {
          setPage(unavailablePage)
          return
        }

        const nextPage = pageFromTab(tab)
        if (
          nextPage.status !== 'connected' ||
          nextPage.pageType !== 'generic_webpage' ||
          nextPage.hostname === 'mail.google.com' || nextPage.hostname === 'github.com' ||
          tab.id === undefined ||
          tab.status === 'loading'
        ) { setPage(nextPage); return }

        try {
          const [result] = await chrome.scripting.executeScript({
            target: { tabId: tab.id },
            func: hasArticleSignals,
          })
          if (disposed || currentRequest !== requestId) return
          setPage(result?.result && isArticlePage(nextPage.url, result.result as ArticleSignals)
            ? { ...nextPage, pageType: classifyPage(new URL(nextPage.url), true) } : nextPage)
        } catch {
          // Tab metadata remains usable when Chrome disallows DOM access.
          if (!disposed && currentRequest === requestId) setPage(nextPage)
        }
      } catch {
        if (!disposed && currentRequest === requestId) setPage(unavailablePage)
      }
    }

    const onActivated = (info: chrome.tabs.TabActiveInfo) => {
      if (hostTabId === undefined && info.windowId === windowId) void refresh()
    }
    const onUpdated = (_tabId: number, change: chrome.tabs.TabChangeInfo, tab: chrome.tabs.Tab) => {
      if (
        (hostTabId === undefined ? tab.windowId === windowId && tab.active : _tabId === hostTabId) &&
        (change.url !== undefined || change.title !== undefined || change.favIconUrl !== undefined || change.status !== undefined)
      ) void refresh()
    }
    const onRemoved = (_tabId: number, info: chrome.tabs.TabRemoveInfo) => {
      if (hostTabId === undefined ? info.windowId === windowId : _tabId === hostTabId) void refresh()
    }
    const onContentNotice = (message: unknown, sender: chrome.runtime.MessageSender) => {
      if (!message || typeof message !== 'object' || sender.id !== chrome.runtime.id ||
        (hostTabId === undefined ? sender.tab?.windowId !== windowId : sender.tab?.id !== hostTabId)) return
      const type = (message as { type?: unknown }).type
      if (type === 'ATREUS_CONTENT_READY' || type === 'ATREUS_CONTENT_CHANGED') void refresh()
    }

    chrome.tabs.onActivated.addListener(onActivated)
    chrome.tabs.onUpdated.addListener(onUpdated)
    chrome.tabs.onRemoved.addListener(onRemoved)
    chrome.runtime.onMessage.addListener(onContentNotice)

    if (hostTabId !== undefined) void refresh()
    else void chrome.windows.getCurrent().then((window) => {
      if (disposed) return
      windowId = window.id
      void refresh()
    }).catch(() => {
      if (!disposed) setPage(unavailablePage)
    })

    return () => {
      disposed = true
      requestId++
      chrome.tabs.onActivated.removeListener(onActivated)
      chrome.tabs.onUpdated.removeListener(onUpdated)
      chrome.tabs.onRemoved.removeListener(onRemoved)
      chrome.runtime.onMessage.removeListener(onContentNotice)
    }
  }, [hostTabId])

  return page
}
