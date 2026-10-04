import type { AnalysisErrorCode } from '../ai/types'

export interface XPost {
  id: string
  authorName?: string
  authorHandle?: string
  text: string
  createdAt?: string
  url?: string
  replyToId?: string
  quotedPost?: { id?: string; authorHandle?: string; text: string; url?: string }
}

export interface XThreadDocument {
  rootPostId: string
  authorName?: string
  authorHandle?: string
  posts: XPost[]
  canonicalUrl: string
  combinedText: string
  isThread: boolean
  partial: boolean
}

export interface XPostCandidate extends XPost {
  replyToHandle?: string
  continuationHint?: boolean
}

export interface XAnalysis {
  tldr: string
  mainArgument?: string
  keyIdeas: { title: string; explanation: string; postId?: string }[]
  claims: { claim: string; context?: string; postId?: string }[]
  frameworks: { name: string; explanation: string; postId?: string }[]
  examples: { title?: string; explanation: string; postId?: string }[]
  actionItems: { action: string; reason?: string; postId?: string }[]
  caveats: { title: string; explanation: string; postId?: string }[]
}

export type XAnalysisState =
  | { status: 'idle' }
  | { status: 'loading'; identity: string }
  | { status: 'ready'; identity: string; analysis: XAnalysis }
  | { status: 'error'; identity?: string; code: AnalysisErrorCode; message: string }

export type AnalyzeXResponse =
  | { ok: true; analysis: XAnalysis; generation?: { provider: string; model: string } }
  | { ok: false; error: { code: AnalysisErrorCode; message: string } }
