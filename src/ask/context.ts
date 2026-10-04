import type { VideoAnalysisState } from '../ai/types'
import type { CurrentPage } from '../lib/currentPage'
import type { PageContentState } from '../types/pageContent'
import type { YouTubeTranscriptState } from '../types/youtube'
import { getYouTubeVideoId } from '../youtube/getVideoId'
import type { AskRequest } from './types'
import type { ArticleAnalysisState } from '../article/types'
import type { XAnalysisState } from '../x/types'
import { getXPostId } from '../x/identity'
import { normalizeProductUrl } from '../shopping/identity'
import type { ProductAnalysisState } from '../shopping/types'
import type { ComparisonState } from '../shopping/comparison/types'
import { productContentIdentity } from '../shopping/identity'

export function getSourceIdentity(page: CurrentPage, content?: PageContentState): string {
  if (page.status !== 'connected') return 'unavailable'
  if (page.pageType === 'youtube_video') {
    const videoId = getYouTubeVideoId(page.url)
    return videoId ? `youtube:${videoId}` : 'unavailable'
  }
  if (page.pageType === 'x_post' || page.pageType === 'x_thread') {
    const id = getXPostId(page.url)
    return id ? `x:${id}` : 'unavailable'
  }
  if (page.pageType === 'ecommerce_product') {
    if (content?.status === 'ready' && content.content?.url === page.url && content.content.shopping?.product) {
      const document = content.content.shopping.product
      return document.selectedVariants && Object.keys(document.selectedVariants).length
        ? productContentIdentity(document) : document.sourceId
    }
    try { return `product:${normalizeProductUrl(page.url)}` } catch { return 'unavailable' }
  }
  try {
    const url = new URL(page.url)
    if (url.hostname === 'mail.google.com') return `app:${url.href}`
    url.hash = ''
    return `webpage:${url.href}`
  } catch { return 'unavailable' }
}

export type AskContext =
  | { status: 'ready'; source: AskRequest['source'] }
  | { status: 'waiting'; message: string }
  | { status: 'unavailable'; message: string }

export function getAskContext(
  page: CurrentPage,
  content: PageContentState,
  transcript: YouTubeTranscriptState,
  analysis: VideoAnalysisState,
  articleAnalysis?: ArticleAnalysisState,
  xAnalysis?: XAnalysisState,
  productAnalysis?: ProductAnalysisState,
  comparison?: ComparisonState,
): AskContext {
  if (page.status !== 'connected') return { status: 'unavailable', message: 'Open a webpage to ask Aristotle.' }
  if (page.pageType === 'youtube_video') {
    const videoId = getYouTubeVideoId(page.url)
    if (!videoId) return { status: 'unavailable', message: 'This YouTube video is unavailable.' }
    if (transcript.status === 'unavailable' && transcript.videoId === videoId) {
      return { status: 'unavailable', message: transcript.reason === 'partial_captions'
        ? 'Captions cover only part of this video. Aristotle cannot answer for the full video.'
        : 'Transcript unavailable for this video.' }
    }
    if (transcript.status !== 'ready' || transcript.videoId !== videoId || transcript.transcript.videoId !== videoId) {
      return { status: 'waiting', message: 'Waiting for the current video transcript...' }
    }
    const youtube = content.status === 'ready' && content.content?.youtube?.videoId === videoId
      ? content.content.youtube : undefined
    return {
      status: 'ready',
      source: {
        kind: 'youtube', videoId,
        title: youtube?.title || page.title,
        channel: youtube?.channel,
        description: youtube?.description,
        segments: transcript.transcript.segments,
        durationSeconds: transcript.transcript.durationSeconds,
        ...(analysis.status === 'ready' && analysis.videoId === videoId ? { analysis: analysis.analysis } : {}),
      },
    }
  }
  if (page.pageType === 'x_post' || page.pageType === 'x_thread') {
    if (content.status === 'loading') return { status: 'waiting', message: 'Waiting for the visible X post...' }
    const id = getXPostId(page.url)
    const document = content.status === 'ready' && content.content?.url === page.url ? content.content.x : undefined
    if (!id || !document || document.rootPostId !== id) {
      return { status: 'unavailable', message: 'X post content unavailable. It may require login or may have been deleted.' }
    }
    return { status: 'ready', source: { kind: 'x', document,
      ...(xAnalysis?.status === 'ready' ? { analysis: xAnalysis.analysis } : {}) } }
  }
  if (page.pageType === 'x' || page.pageType === 'x_feed' || page.pageType === 'x_profile') {
    return { status: 'unavailable', message: 'Open an individual X post to ask Aristotle.' }
  }
  if (page.pageType === 'ecommerce_product') {
    if (content.status === 'loading') return { status: 'waiting', message: 'Waiting for product details...' }
    const document = content.status === 'ready' && content.content?.url === page.url ? content.content.shopping?.product : undefined
    if (!document) return { status: 'unavailable', message: 'Product details are unavailable.' }
    return { status: 'ready', source: { kind: 'product', document,
      ...(productAnalysis?.status === 'ready' ? { analysis: productAnalysis.analysis } : {}),
      ...(comparison?.status === 'ready' && comparison.comparison.currentProduct.sourceId === document.sourceId
        ? { comparison: comparison.comparison } : {}) } }
  }
  if (page.pageType === 'ecommerce_listing' || page.pageType === 'ecommerce_search' || page.pageType === 'ecommerce_other' || page.pageType === 'ecommerce') {
    return { status: 'unavailable', message: 'Open an individual product to ask Aristotle about it.' }
  }
  if (content.status === 'unavailable') return { status: 'unavailable', message: 'Page content is unavailable.' }
  if (content.status !== 'ready' || !content.content || content.content.url !== page.url) {
    return { status: 'waiting', message: 'Waiting for the current page content...' }
  }
  const extracted = content.content
  if (!extracted.mainText.trim() && !extracted.articleText?.trim()) {
    return { status: 'unavailable', message: 'This page has no readable content yet.' }
  }
  return {
    status: 'ready',
    source: {
      kind: 'webpage',
      url: page.url,
      title: extracted.title || page.title,
      description: extracted.description,
      mainText: extracted.mainText,
      articleText: extracted.articleText,
      headings: extracted.headings,
      metadata: extracted.metadata,
      isArticle: page.pageType === 'article',
      sections: extracted.article?.sections,
      ...(page.pageType === 'article' && articleAnalysis?.status === 'ready'
        ? { articleAnalysis: articleAnalysis.analysis } : {}),
    },
  }
}
