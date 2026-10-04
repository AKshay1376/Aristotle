import type { XThreadDocument } from '../x/types'
import type { ProductDocument, ShoppingPageType } from '../shopping/types'

export interface ExtractedPageContent {
  url: string
  title: string
  description?: string
  canonicalUrl?: string
  language?: string
  headings: { level: 1 | 2 | 3; text: string }[]
  mainText: string
  articleText?: string
  article?: {
    author?: string
    publication?: string
    publishedAt?: string
    updatedAt?: string
    accessLimited?: boolean
    sections: { heading?: string; text: string; anchorId?: string }[]
  }
  metadata?: Record<string, string>
  youtube?: {
    videoId?: string
    title?: string
    channel?: string
    description?: string
    url: string
  }
  x?: XThreadDocument
  shopping?: { kind: ShoppingPageType; product?: ProductDocument }
}

export type ExtractPageRequest = { type: 'ATREUS_EXTRACT_PAGE' }

export type ExtractPageResponse =
  | { ok: true; content: ExtractedPageContent }
  | { ok: false; error: string }

export type ContentScriptNotice = {
  type: 'ATREUS_CONTENT_READY' | 'ATREUS_CONTENT_CHANGED'
}

export type PageContentState = {
  status: 'loading' | 'ready' | 'unavailable'
  content?: ExtractedPageContent
}
