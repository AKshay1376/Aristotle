import { formatTimestamp } from '../ai/chunking'
import type { VideoAnalysisState } from '../ai/types'
import type { ChatMessage } from '../ask/types'
import type { CurrentPage } from '../lib/currentPage'
import type { PageContentState } from '../types/pageContent'
import { getYouTubeVideoId } from '../youtube/getVideoId'
import { getXPostId } from '../x/identity'
import type { SavedInsightDraft, SavedSource, SavedTimestamp } from './types'

const compact = (value: string | undefined, max: number): string =>
  (value ?? '').replace(/\s+/g, ' ').trim().slice(0, max)

export function sourceFromCurrentPage(page: CurrentPage, content: PageContentState): SavedSource | undefined {
  if (page.status !== 'connected') return undefined
  const extracted = content.status === 'ready' && content.content?.url === page.url ? content.content : undefined
  if (page.pageType === 'youtube_video') {
    const videoId = getYouTubeVideoId(page.url)
    if (!videoId) return undefined
    const youtube = extracted?.youtube?.videoId === videoId ? extracted.youtube : undefined
    return {
      type: 'youtube', title: compact(youtube?.title || page.title, 300), url: page.url,
      videoId, ...(youtube?.channel ? { channel: compact(youtube.channel, 200) } : {}),
    }
  }
  if (page.pageType === 'x_post' || page.pageType === 'x_thread') {
    const postId = getXPostId(page.url)
    if (!postId) return undefined
    const x = extracted?.x?.rootPostId === postId ? extracted.x : undefined
    if (!x) return undefined
    return { type: 'x', title: compact(`${x.isThread ? 'Thread' : 'Post'} by @${x.authorHandle || 'author'}`, 300),
      url: x.canonicalUrl }
  }
  if (page.pageType === 'ecommerce_product' && extracted?.shopping?.product) {
    const product = extracted.shopping.product
    return { type: 'product', title: compact(product.title, 300), url: product.normalizedUrl,
      productId: product.sourceId }
  }
  if (page.pageType === 'ecommerce_product') return undefined
  return {
    type: page.pageType === 'article' ? 'article' : 'webpage',
    title: compact(extracted?.title || page.title, 300), url: page.url,
  }
}

export function manualSourceDraft(
  source: SavedSource,
  content: PageContentState,
  analysis: VideoAnalysisState,
): SavedInsightDraft {
  const extracted = content.status === 'ready' && content.content &&
    (content.content.url === source.url || (source.type === 'x' && content.content.x?.rootPostId === getXPostId(source.url)) ||
      (source.type === 'product' && content.content.shopping?.product?.sourceId === source.productId))
    ? content.content : undefined
  const summary = source.type === 'youtube' && analysis.status === 'ready' && analysis.videoId === source.videoId
    ? analysis.analysis.tldr : undefined
  const videoDescription = source.type === 'youtube' && extracted?.youtube?.videoId === source.videoId
    ? extracted?.youtube?.description : undefined
  return {
    title: source.title,
    content: compact(summary || videoDescription || (source.type === 'x' ? extracted?.x?.combinedText : undefined) ||
      (source.type === 'product' ? [extracted?.shopping?.product?.description,
        extracted?.shopping?.product?.price?.display,
        extracted?.shopping?.product?.specifications.map((item) => `${item.name}: ${item.value}`).join('; ')].filter(Boolean).join(' · ') : undefined) ||
      (source.type === 'article' ? extracted?.articleText : undefined) ||
      extracted?.description || extracted?.articleText || extracted?.mainText ||
      (source.type === 'youtube' ? 'Saved YouTube video' : 'Saved webpage'), 1_000),
    source,
    origin: 'page',
  }
}

const savedTimestamp = (seconds: number | undefined): SavedTimestamp | undefined =>
  seconds !== undefined && Number.isFinite(seconds) && seconds >= 0
    ? { seconds, label: formatTimestamp(seconds) } : undefined

export function analysisDraft(source: SavedSource, heading: string, body?: string, seconds?: number): SavedInsightDraft {
  const timestamp = savedTimestamp(seconds)
  return {
    title: compact(heading, 300),
    content: compact(body || heading, 4_000),
    source,
    ...(timestamp ? { timestamp } : {}),
    origin: 'analysis',
  }
}

export function chatAnswerDraft(source: SavedSource, message: ChatMessage): SavedInsightDraft | undefined {
  if (message.role !== 'assistant') return undefined
  const answer = compact(message.content, 20_000)
  if (!answer) return undefined
  const sentence = answer.split(/(?<=[.!?])\s+/)[0]
  const firstTimestamp = message.timestamps?.find((item) => Number.isFinite(item.seconds) && item.seconds >= 0)
  return {
    title: compact(sentence || 'Ask Aristotle answer', 120),
    content: answer,
    source,
    ...(firstTimestamp ? { timestamp: savedTimestamp(firstTimestamp.seconds) } : {}),
    origin: 'chat',
  }
}
