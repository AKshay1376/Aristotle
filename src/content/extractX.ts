import { getXPostId } from '../x/identity'
import { assembleXThread } from '../x/thread'
import type { XPostCandidate, XThreadDocument } from '../x/types'
import { isAristotleNode } from './uiIsolation'

const clean = (value: string | null | undefined, max = 10_000) => (value || '').replace(/\s+/g, ' ').trim().slice(0, max)
const statusLinks = (root: Element) => [...root.querySelectorAll<HTMLAnchorElement>('a[href*="/status/"]')]
  .filter((link) => !link.closest('[data-testid="quoteTweet"], [hidden], [aria-hidden="true"]') &&
    link.getClientRects().length > 0)

function postCandidate(article: Element): XPostCandidate | undefined {
  const permalink = article.querySelector('time[datetime]')?.closest<HTMLAnchorElement>('a[href*="/status/"]')
  const link = permalink && !permalink.closest('[data-testid="quoteTweet"]') ? permalink
    : statusLinks(article).find((item) => getXPostId(item.href))
  const id = link && getXPostId(link.href)
  if (!id) return undefined
  const url = new URL(link.href)
  const handle = /^\/([A-Za-z0-9_]+)\/status\//.exec(url.pathname)?.[1]
  const textNode = [...article.querySelectorAll('[data-testid="tweetText"], [lang]')]
    .find((item) => !item.closest('[data-testid="quoteTweet"], [hidden], [aria-hidden="true"]') && item.getClientRects().length > 0)
  const text = clean(textNode?.textContent)
  if (!text) return undefined
  const quoteNode = article.querySelector('[data-testid="quoteTweet"]')
  const quote = quoteNode && quoteNode.getClientRects().length > 0 ? quoteNode : null
  const quoteLink = quote && [...quote.querySelectorAll<HTMLAnchorElement>('a[href*="/status/"]')]
    .find((item) => getXPostId(item.href))
  const quoteContent = quote?.querySelector('[data-testid="tweetText"], [lang]')
  const quoteText = quoteContent && quoteContent.getClientRects().length > 0 ? clean(quoteContent.textContent, 5_000) : ''
  const authorName = clean(article.querySelector('[data-testid="User-Name"] span')?.textContent, 200) || undefined
  const context = clean((article as HTMLElement).innerText, 1_000)
  const replyToHandle = /Replying to\s+@([A-Za-z0-9_]+)/i.exec(context)?.[1]
  const createdAt = article.querySelector<HTMLTimeElement>('time[datetime]')?.dateTime
  return { id, authorName, authorHandle: handle, text, createdAt, url: `${url.origin}${url.pathname}`,
    replyToHandle, continuationHint: Boolean(replyToHandle || /Show this thread/i.test(context)),
    ...(quoteText ? { quotedPost: { text: quoteText, id: quoteLink ? getXPostId(quoteLink.href) : undefined,
      authorHandle: quoteLink ? /^\/([A-Za-z0-9_]+)\/status\//.exec(new URL(quoteLink.href).pathname)?.[1] : undefined,
      url: quoteLink?.href } } : {}) }
}

export function extractXDocument(): XThreadDocument | undefined {
  if (!getXPostId(location.href)) return undefined
  const articles = [...document.querySelectorAll('article[data-testid="tweet"], main article')]
    .filter((item) => !isAristotleNode(item) && !item.closest('[data-testid="quoteTweet"]') && item.getClientRects().length > 0)
    .slice(0, 50)
  const candidates = articles.map(postCandidate).filter((item): item is XPostCandidate => Boolean(item))
  return assembleXThread(location.href, candidates)
}
