import { isAristotleNode } from '../content/uiIsolation'
import { classifyPage } from '../lib/currentPage'
import { getYouTubeVideoId } from '../youtube/getVideoId'
import { getXPostId } from '../x/identity'
import { isSupportedWorkspaceUrl } from '../workspace/protocol'
import { meaningfulSelection, normalizeSelection, SURROUNDING_LIMIT, validateSelection, type SelectionContext } from './types'

const PRIVATE = 'input,textarea,select,form,[contenteditable]:not([contenteditable="false"]),[role="textbox"],.monaco-editor,.CodeMirror,[data-private],[data-sensitive]'
const IGNORED = `${PRIVATE},script,style,nav,footer,noscript,svg,[hidden],[aria-hidden="true"],iframe`
export function safeSelectionNode(node: Node | null): boolean {
  if (!node || isAristotleNode(node)) return false
  const element = node.nodeType === 1 ? node as Element : node.parentElement
  return !!element && !element.closest(IGNORED)
}
// Bounded walk avoids raw DOM/textContent copies, including hidden or editable descendants.
function nearbyText(root: Element): string {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  let output = '', count = 0, node: Node | null
  while ((node = walker.nextNode()) && count++ < 200 && output.length < SURROUNDING_LIMIT) {
    if (!safeSelectionNode(node)) continue
    let hidden = false
    for (let parent = node.parentElement, i = 0; parent && i < 16; parent = parent.parentElement, i++) {
      const style = getComputedStyle(parent)
      if (style.display === 'none' || style.visibility === 'hidden') { hidden = true; break }
      if (parent === root) break
    }
    if (hidden) continue
    output += ' ' + (node.nodeValue ?? '').slice(0, SURROUNDING_LIMIT - output.length)
  }
  return normalizeSelection(output).slice(0, SURROUNDING_LIMIT)
}
function nearestHeading(element: Element): Element | undefined {
  let current: Element | null = element, budget = 32
  while (current && budget-- > 0 && current !== document.body) {
    if (current.matches('h1,h2,h3')) return current
    let previous = current.previousElementSibling
    while (previous && budget-- > 0) {
      if (previous.matches('h1,h2,h3') && safeSelectionNode(previous)) return previous
      const wrapped = previous.querySelector?.(':scope > h1, :scope > h2, :scope > h3')
      if (wrapped && safeSelectionNode(wrapped)) return wrapped
      previous = previous.previousElementSibling
    }
    current = current.parentElement
  }
}
export function captureSelection(selection: Selection | null, url = location.href): { context: SelectionContext; rect: DOMRect } | undefined {
  if (!selection || selection.isCollapsed || selection.rangeCount !== 1 || !isSupportedWorkspaceUrl(url)) return
  const text = normalizeSelection(selection.toString())
  if (!meaningfulSelection(text) || !safeSelectionNode(selection.anchorNode) || !safeSelectionNode(selection.focusNode)) return
  const range = selection.getRangeAt(0)
  const root = range.commonAncestorContainer
  if (!safeSelectionNode(root)) return
  // Reject a range spanning an editor/private field even when both endpoints are ordinary text.
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT)
  let node: Node | null, count = 0
  while ((node = walker.nextNode())) {
    if (++count > 1_000) return
    if (range.intersectsNode(node) && !safeSelectionNode(node)) return
  }
  const element = (selection.anchorNode!.nodeType === 1 ? selection.anchorNode : selection.anchorNode!.parentElement) as Element
  for (let ancestor: Element | null = element, i = 0; ancestor && i < 24; ancestor = ancestor.parentElement, i++) {
    const style = getComputedStyle(ancestor)
    if (style.display === 'none' || style.visibility === 'hidden') return
  }
  const rect = range.getBoundingClientRect()
  if (!rect.width && !rect.height) return
  const parsed = new URL(url), type = classifyPage(parsed, !!element.closest('article'))
  const videoId = getYouTubeVideoId(url)
  // Prefer the selected post's real permalink, never a different feed/root post.
  const quote = element.closest('[data-testid="quoteTweet"]')
  const postElement = quote || element.closest('article')
  const postUrl = type.startsWith('x') ? [...(postElement?.querySelectorAll('a[href*="/status/"]') ?? [])].slice(0,12)
    .find(link => quote || !link.closest('[data-testid="quoteTweet"]'))?.getAttribute('href') : undefined
  const postLink = postUrl ? new URL(postUrl, url).href : undefined
  const postId = getXPostId(postLink || url)
  const sourceType = videoId ? 'youtube' : type.startsWith('x') && postId ? 'x' : type === 'article' ? 'article' : 'webpage'
  const sourceUrl = sourceType === 'x' && postLink ? postLink : url
  const heading = nearestHeading(element), headingText = normalizeSelection(heading?.textContent ?? '').slice(0,250)
  const paragraph = element.closest('p,li,blockquote,td,dd')
  const surroundingText = paragraph ? nearbyText(paragraph) : undefined
  const context = validateSelection({ id: crypto.randomUUID(), text, sourceType, url: sourceUrl, pageUrl: url,
    sourceId: videoId ? `youtube:${videoId}` : postId && sourceType === 'x' ? `x:${postId}` : `webpage:${url.split('#')[0]}`,
    sourceTitle: normalizeSelection(document.title).slice(0,300) || parsed.hostname, capturedAt: Date.now(),
    ...(videoId ? { videoId } : {}), ...(sourceType === 'x' ? { postId } : {}),
    ...(headingText ? { heading: headingText, ...(heading?.id ? { anchorId: heading.id.slice(0,250) } : {}) } : {}),
    ...(surroundingText && surroundingText !== text ? { surroundingText } : {}) })
  return context ? { rect, context } : undefined
}
