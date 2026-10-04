export type PageType =
  | 'youtube_video'
  | 'youtube'
  | 'x_post'
  | 'x_thread'
  | 'x_profile'
  | 'x_feed'
  | 'x'
  | 'article'
  | 'ecommerce'
  | 'ecommerce_product'
  | 'ecommerce_listing'
  | 'ecommerce_search'
  | 'ecommerce_other'
  | 'generic_webpage'
  | 'unsupported'

export type ConnectionStatus = 'loading' | 'connected' | 'unavailable'

export type CurrentPage = {
  tabId?: number
  title: string
  url: string
  hostname: string
  faviconUrl?: string
  pageType: PageType
  status: ConnectionStatus
}

export const unavailablePage: CurrentPage = {
  title: 'Page unavailable',
  url: '',
  hostname: '',
  pageType: 'unsupported',
  status: 'unavailable',
}

const isDomain = (hostname: string, domain: string) =>
  hostname === domain || hostname.endsWith(`.${domain}`)

const isBrandedDomain = (hostname: string, brand: string) =>
  hostname === brand || hostname.startsWith(`${brand}.`) || hostname.includes(`.${brand}.`)

export function classifyPage(url: URL, isArticle = false): PageType {
  const hostname = url.hostname.toLowerCase()
  const pathname = url.pathname.toLowerCase()

  if (isDomain(hostname, 'youtu.be')) {
    return pathname !== '/' && pathname !== '' ? 'youtube_video' : 'youtube'
  }
  if (isDomain(hostname, 'youtube.com')) {
    return pathname === '/watch' ? 'youtube_video' : 'youtube'
  }

  if (isDomain(hostname, 'x.com') || isDomain(hostname, 'twitter.com')) {
    if (/^\/[A-Za-z0-9_]+\/status\/\d+/.test(url.pathname)) return 'x_post'
    if (pathname === '/' || /^\/(home|explore|search|notifications|i)(\/|$)/.test(pathname)) return 'x_feed'
    if (/^\/[A-Za-z0-9_]+\/?$/.test(url.pathname)) return 'x_profile'
    return 'x'
  }

  if (
    ['flipkart.com', 'myntra.com', 'ajio.com', 'nike.com'].some((domain) => isDomain(hostname, domain)) ||
    ['amazon', 'adidas', 'puma'].some((brand) => isBrandedDomain(hostname, brand))
  ) {
    return 'ecommerce'
  }

  return isArticle ? 'article' : 'generic_webpage'
}

export function pageFromTab(tab: chrome.tabs.Tab): CurrentPage {
  const rawUrl = tab.pendingUrl || tab.url
  if (!rawUrl) return unavailablePage

  try {
    const url = new URL(rawUrl)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return unavailablePage

    return {
      tabId: tab.id,
      title: tab.title?.trim() || url.hostname,
      url: url.href,
      hostname: url.hostname.replace(/^www\./, ''),
      faviconUrl: tab.favIconUrl,
      pageType: classifyPage(url),
      status: 'connected',
    }
  } catch {
    return unavailablePage
  }
}
