import type { ExtractedPageContent } from '../types/pageContent'
import { extractXDocument } from './extractX'
import { extractProduct } from './extractProduct'
import { ARISTOTLE_EXCLUDED, isAristotleNode } from './uiIsolation'

const MAX_MAIN_TEXT = 50_000
const MAX_ARTICLE_TEXT = 150_000
const MAX_TEXT_NODES = 15_000
const EXCLUDED = [
  ARISTOTLE_EXCLUDED,
  'script', 'style', 'noscript', 'svg', 'nav', 'footer', 'header',
  'aside', 'form', 'input', 'textarea', 'select', '[contenteditable]', 'button', 'iframe', 'template',
  '[hidden]', '[inert]', '[aria-hidden="true"]',
  '[id*="advert" i]', '[class*="advert" i]', '[data-ad]',
  '[class*="sidebar" i]', '[id*="sidebar" i]',
  '[class*="cookie" i]', '[id*="cookie" i]',
  '[class*="recommend" i]', '[id*="recommend" i]',
  '[class*="related" i]', '[id*="related" i]',
  '[class*="newsletter" i]', '[id*="newsletter" i]',
  '[class*="subscribe" i]', '[id*="subscribe" i]',
  '[class*="comment" i]', '[id*="comment" i]',
  '[class*="paywall" i]', '[id*="paywall" i]',
  '[role="complementary"]', '[role="navigation"]', '[role="dialog"]',
  '.ad', '.ads', '#ad',
].join(',')
const BLOCKS = 'p,h1,h2,h3,h4,h5,h6,li,blockquote,pre,td,th,div,section,article,main,body'
const OG_PROPERTIES = [
  'og:title', 'og:description', 'og:type', 'og:url', 'og:site_name', 'og:image',
] as const

function normalize(value: string, limit = Infinity) {
  return value.replace(/\s+/g, ' ').trim().slice(0, limit)
}

function metaContent(selector: string, limit = 2_000): string | undefined {
  const content = document.querySelector<HTMLMetaElement>(selector)?.content
  return content ? normalize(content, limit) || undefined : undefined
}

function readableText(root: Element, maxChars: number): string {
  const blocks = new Map<Element, string[]>()
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  let node: Node | null
  let inspected = 0
  let collected = 0

  while ((node = walker.nextNode()) && inspected++ < MAX_TEXT_NODES && collected < maxChars * 2) {
    const raw = node.nodeValue
    const parent = node.parentElement
    if (!raw || !parent || !raw.trim() || parent.closest(EXCLUDED) || parent.getClientRects().length === 0) continue

    const text = normalize(raw, maxChars)
    if (!text) continue
    const block = parent.closest(BLOCKS) || parent
    const parts = blocks.get(block) || []
    parts.push(text)
    blocks.set(block, parts)
    collected += text.length
  }

  const seen = new Set<string>()
  const output: string[] = []
  let outputLength = 0

  for (const parts of blocks.values()) {
    const text = normalize(parts.join(' '))
    const key = text.toLowerCase()
    if (!text || seen.has(key)) continue
    seen.add(key)

    const remaining = maxChars - outputLength
    if (remaining <= 0) break
    const clipped = text.slice(0, remaining)
    output.push(clipped)
    outputLength += clipped.length + 1
  }

  return output.join('\n').trim()
}

function canonicalUrl(): string | undefined {
  const href = document.querySelector<HTMLLinkElement>('link[rel~="canonical"]')?.href
  if (!href) return undefined
  try {
    const url = new URL(href, location.href)
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : undefined
  } catch {
    return undefined
  }
}

function selectedOpenGraph(): Record<string, string> | undefined {
  const metadata: Record<string, string> = {}
  for (const property of OG_PROPERTIES) {
    const value = metaContent(`meta[property="${property}"]`)
    if (value) metadata[property] = value
  }
  return Object.keys(metadata).length ? metadata : undefined
}

function firstText(...selectors: string[]): string | undefined {
  for (const selector of selectors) {
    const value = document.querySelector(selector)?.textContent
    if (value) {
      const cleaned = normalize(value, 5_000)
      if (cleaned) return cleaned
    }
  }
  return undefined
}

function structuredArticle(): Record<string, unknown> | undefined {
  const articleType = /^(Article|NewsArticle|BlogPosting)$/i
  const find = (value: unknown, depth = 0): Record<string, unknown> | undefined => {
    if (depth > 6 || !value || typeof value !== 'object') return undefined
    if (Array.isArray(value)) return value.map((item) => find(item, depth + 1)).find(Boolean)
    const item = value as Record<string, unknown>
    const types = Array.isArray(item['@type']) ? item['@type'] : [item['@type']]
    if (types.some((type) => typeof type === 'string' && articleType.test(type))) return item
    return find(item['@graph'], depth + 1) || find(item.mainEntity, depth + 1)
  }
  for (const node of [...document.querySelectorAll('script[type="application/ld+json"]')].slice(0, 12)) {
    try { const found = find(JSON.parse(node.textContent || '')); if (found) return found } catch { /* Malformed site metadata. */ }
  }
  return undefined
}

function structuredText(value: unknown): string | undefined {
  if (typeof value === 'string') return normalize(value, 300) || undefined
  if (Array.isArray(value)) return structuredText(value[0])
  if (value && typeof value === 'object') return structuredText((value as Record<string, unknown>).name)
  return undefined
}

function readableSections(root: Element) {
  const sections: { heading?: string; text: string; anchorId?: string }[] = []
  const seen = new Set<string>()
  let heading: string | undefined
  let anchorId: string | undefined
  let current: string[] = []
  let length = 0
  let inspected = 0
  const flush = () => {
    if (current.length) sections.push({ ...(heading ? { heading } : {}), text: current.join('\n'),
      ...(anchorId ? { anchorId } : {}) })
    current = []
  }
  for (const element of root.querySelectorAll('h1,h2,h3,p,li,blockquote,pre')) {
    if (++inspected > 15_000) break
    if (element.closest(EXCLUDED) || element.getClientRects().length === 0) continue
    const tag = element.tagName.toLowerCase()
    if (tag === 'p' && element.closest('li,blockquote')) continue
    const value = normalize(element.textContent || '', Math.max(0, MAX_ARTICLE_TEXT - length))
    if (!value) continue
    if (/^h[123]$/.test(tag)) {
      flush()
      heading = value.slice(0, 250)
      anchorId = element.id || element.closest('[id]')?.id || undefined
      continue
    }
    if (value.length < 20 && tag !== 'li') continue
    const key = value.toLocaleLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    current.push(value)
    length += value.length + 1
    if (length >= MAX_ARTICLE_TEXT) break
  }
  flush()
  return sections.slice(0, 200)
}

function youtubeMetadata(metadata: Record<string, string> | undefined, description: string | undefined) {
  const host = location.hostname.toLowerCase()
  const isYoutube = host === 'youtube.com' || host.endsWith('.youtube.com')
  const isShortLink = host === 'youtu.be' || host.endsWith('.youtu.be')
  const url = new URL(location.href)
  if (!(isYoutube && url.pathname === '/watch') && !isShortLink) return undefined

  const videoId = isShortLink ? url.pathname.split('/').filter(Boolean)[0] : url.searchParams.get('v') || undefined
  const title = firstText('ytd-watch-metadata h1', 'h1.title') || metadata?.['og:title'] || normalize(document.title.replace(/\s*-\s*YouTube$/, ''), 500)
  const channel = firstText('#owner #channel-name a', 'ytd-watch-metadata #channel-name a', 'ytd-channel-name a') || metaContent('meta[itemprop="author"]', 500)
  const videoDescription = firstText('#description-inline-expander', 'ytd-watch-metadata #description') || description || metadata?.['og:description']

  return {
    videoId,
    title,
    channel,
    description: videoDescription ? normalize(videoDescription, 5_000) : undefined,
    url: location.href,
  }
}

export function extractPageContent(): ExtractedPageContent {
  // App views are read only after an explicit skill/Ask action. The ordinary
  // page refresh must not collect inbox rows or private repository content.
  if (location.hostname === 'mail.google.com' || location.hostname === 'github.com') {
    return { url: location.href, title: normalize(document.title, 500), headings: [], mainText: '' }
  }
  const metadata = selectedOpenGraph()
  const description = metaContent('meta[name="description" i]') || metadata?.['og:description']
  const article = [...document.querySelectorAll('article')]
    .filter((node) => !isAristotleNode(node))
    .sort((a, b) => (b.textContent?.length ?? 0) - (a.textContent?.length ?? 0))[0]
  const main = [...document.querySelectorAll('main, [role="main"]')].find((node) => !isAristotleNode(node)) || article || document.body
  const structured = structuredArticle()
  const headings = Array.from(document.querySelectorAll<HTMLHeadingElement>('h1,h2,h3'))
    .filter((heading) => !heading.closest(EXCLUDED) && heading.getClientRects().length > 0)
    .map((heading) => ({
      level: Number(heading.tagName.slice(1)) as 1 | 2 | 3,
      text: normalize(heading.textContent || '', 250),
    }))
    .filter((heading) => heading.text)
    .filter((heading, index, all) => all.findIndex((other) => other.level === heading.level && other.text === heading.text) === index)
    .slice(0, 60)

  const articleMetadata = Boolean(structured || /^article(?:\.|$)/i.test(metadata?.['og:type'] ?? ''))
  const substantialArticle = (article?.textContent?.trim().length ?? 0) >= 350 && (article?.querySelectorAll('p').length ?? 0) >= 2
  const mainLongForm = (main?.textContent?.trim().length ?? 0) >= 800 &&
    (main?.querySelectorAll('p').length ?? 0) >= 3 && (main?.querySelectorAll('h1,h2,h3').length ?? 0) >= 2 &&
    (/\/(docs?|guides?|learn|manual|reference|tutorials?)(\/|$)/i.test(location.pathname) ||
      Boolean(document.querySelector('meta[property="article:published_time"], meta[name="author"], time[datetime]')))
  const articleRoot = articleMetadata ? article || main : substantialArticle ? article : mainLongForm ? main : undefined
  const sections = articleRoot ? readableSections(articleRoot) : []
  const articleText = sections.map((section) => [section.heading, section.text].filter(Boolean).join('\n')).join('\n\n').slice(0, MAX_ARTICLE_TEXT)
  const language = normalize(document.documentElement.lang || metaContent('meta[http-equiv="content-language" i]', 100) || '', 100)

  return {
    url: location.href,
    title: normalize(document.title || metadata?.['og:title'] || '', 500),
    description,
    canonicalUrl: canonicalUrl(),
    language: language || undefined,
    headings,
    mainText: main ? readableText(main, MAX_MAIN_TEXT) : '',
    articleText: articleText || undefined,
    article: articleRoot ? {
      author: metaContent('meta[name="author" i]', 300) || structuredText(structured?.author),
      publication: metadata?.['og:site_name'] || structuredText(structured?.publisher),
      publishedAt: metaContent('meta[property="article:published_time"]', 100) ||
        metaContent('meta[name="datePublished" i]', 100) || structuredText(structured?.datePublished) ||
        document.querySelector<HTMLTimeElement>('time[datetime]')?.dateTime,
      updatedAt: metaContent('meta[property="article:modified_time"]', 100) || structuredText(structured?.dateModified),
      accessLimited: structured?.isAccessibleForFree === false ||
        Boolean(document.querySelector('[class*="paywall" i], [id*="paywall" i], [data-testid*="paywall" i]')),
      sections,
    } : undefined,
    metadata,
    youtube: youtubeMetadata(metadata, description),
    x: extractXDocument(),
    shopping: (() => { try { return extractProduct() } catch { return undefined } })(),
  }
}
