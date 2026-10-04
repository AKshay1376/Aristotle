import type { AnalysisErrorCode } from '../ai/types'

export interface ArticleSection { heading?: string; text: string; anchorId?: string }

export interface ArticleDocument {
  title: string
  url: string
  canonicalUrl?: string
  author?: string
  publication?: string
  publishedAt?: string
  updatedAt?: string
  description?: string
  headings: { level: 1 | 2 | 3; text: string }[]
  body: string
  sections: ArticleSection[]
  wordCount: number
  readingTimeMinutes: number
  partial: boolean
}

export interface ArticleAnalysis {
  tldr: string
  coreThesis?: string
  keyIdeas: { title: string; explanation: string; section?: string }[]
  arguments: { claim: string; reasoning?: string; evidence?: string; section?: string }[]
  frameworks: { name: string; explanation: string; section?: string }[]
  examples: { title?: string; explanation: string; section?: string }[]
  actionItems: { action: string; reason?: string; section?: string }[]
  questionsOrCaveats: { title: string; explanation: string; section?: string }[]
}

export type ArticleAnalysisState =
  | { status: 'idle' }
  | { status: 'loading'; identity: string }
  | { status: 'ready'; identity: string; analysis: ArticleAnalysis }
  | { status: 'error'; identity?: string; code: AnalysisErrorCode; message: string }

export type AnalyzeArticleResponse =
  | { ok: true; analysis: ArticleAnalysis; generation?: { provider: string; model: string } }
  | { ok: false; error: { code: AnalysisErrorCode; message: string } }
