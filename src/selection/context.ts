import type { SelectionContext } from './types'
import { normalizeSelection, sameSelectionPage } from './types'
import type { TranscriptSegment } from '../types/youtube'
import type { PageContentState } from '../types/pageContent'
import type { AskSource } from '../ask/types'
import type { SavedInsightDraft, SavedSource } from '../saved/types'
import { formatTimestamp } from '../ai/chunking'
import { explanationFromGroups } from '../knowledge/adapters'

export function groundSelection(capture: SelectionContext, content: PageContentState, segments?: TranscriptSegment[]): SelectionContext {
  const result = { ...capture }; delete result.timestampSeconds
  if (capture.videoId && segments?.length) {
    // Unique verbatim match only, bounded windows for multiline transcript selections.
    const target = normalizeSelection(capture.text).toLocaleLowerCase(), hits: number[] = []
    for (let i = 0; i < segments.length && hits.length < 2; i++) {
      let joined = ''
      for (let j = i; j < Math.min(i + 12,segments.length) && joined.length < target.length + 500; j++) {
        joined = normalizeSelection(joined + ' ' + segments[j].text).toLocaleLowerCase()
        if (joined.includes(target)) { hits.push(i); break }
      }
    }
    // Overlapping windows can match the same passage; require a unique exact segment first.
    const exact = segments.filter(s => normalizeSelection(s.text).toLocaleLowerCase().includes(target))
    if (exact.length === 1) result.timestampSeconds = exact[0].start
    else if (!exact.length && hits.length === 1) result.timestampSeconds = segments[hits[0]].start
  }
  if (content.status === 'ready' && content.content && sameSelectionPage(content.content.url, capture.pageUrl ?? capture.url)) {
    const product = content.content.shopping?.product
    if (product) {
      result.sourceType = 'product'; result.productId = product.sourceId
      result.sourceId = product.sourceId; result.sourceTitle = product.title; result.url = product.normalizedUrl
    }
    if (content.content.article && result.sourceType === 'webpage') result.sourceType = 'article'
  }
  return result
}
export function selectionAskSource(selection: SelectionContext): AskSource {
  return { kind: 'webpage', title: selection.sourceTitle, url: selection.url,
    mainText: selection.text + (selection.surroundingText ? '\nNearby source context: ' + selection.surroundingText : ''),
    headings: selection.heading ? [{ level: 2, text: selection.heading }] : [],
    ...(selection.heading ? { isArticle: true, sections: [{ heading: selection.heading, text: selection.text,
      ...(selection.anchorId ? { anchorId: selection.anchorId } : {}) }] } : {}) }
}
export function selectionSavedSource(selection: SelectionContext): SavedSource {
  const url = new URL(selection.url)
  if (selection.anchorId && selection.sourceType === 'article') url.hash = selection.anchorId
  return { type: selection.sourceType, title: selection.sourceTitle, url: url.href,
    capturedAt: selection.capturedAt, ...(selection.heading ? { heading: selection.heading } : {}),
    ...(selection.anchorId ? { anchorId: selection.anchorId } : {}), ...(selection.postId ? { postId: selection.postId } : {}),
    ...(selection.videoId ? { videoId: selection.videoId } : {}), ...(selection.productId ? { productId: selection.productId } : {}) }
}
export function selectionDraft(selection: SelectionContext): SavedInsightDraft {
  return { title: selection.heading || selection.text.slice(0,120), content: selection.text +
    (selection.heading ? `\nSection: ${selection.heading}` : '') + (selection.postId ? `\nPost: ${selection.postId}` : '') +
    '', source: selectionSavedSource(selection), origin: 'chat',
    ...(selection.timestampSeconds !== undefined ? { timestamp: { seconds: selection.timestampSeconds, label: formatTimestamp(selection.timestampSeconds) } } : {}) }
}
export function selectionVisualization(selection: SelectionContext) {
  const data = explanationFromGroups(`selection:${selection.id}`, 'Selected text', selection.text.slice(0,4000),
    { 'Selected passage': [{ heading: selection.heading || 'Original passage', body: selection.text.slice(0,2000) }] },
    { sourceLabel: selection.sourceTitle })
  const ref = selection.timestampSeconds !== undefined ? { id: 'selection-ref', kind: 'timestamp' as const, seconds: selection.timestampSeconds, label: formatTimestamp(selection.timestampSeconds) }
    : selection.postId ? { id: 'selection-ref', kind: 'post' as const, postId: selection.postId, label: 'Selected post' }
    : selection.heading ? { id: 'selection-ref', kind: 'heading' as const, label: selection.heading, ...(selection.anchorId ? { anchorId: selection.anchorId } : {}) }
    : { id: 'selection-ref', kind: 'source' as const, label: selection.sourceTitle }
  data.references = [ref]; data.nodes = data.nodes.map(n => ({ ...n, referenceId: ref.id }))
  return data
}
