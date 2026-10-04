import type { VideoAnalysis, AnalysisErrorCode } from '../ai/types'
import type { TranscriptSegment } from '../types/youtube'
import type { ArticleAnalysis } from '../article/types'
import type { XAnalysis, XThreadDocument } from '../x/types'
import type { ProductAnalysis, ProductDocument } from '../shopping/types'
import type { ProductComparison } from '../shopping/comparison/types'
import type { AskProjectContext } from './projectContext'
import type { AskContextPackage } from '../context/model'
import type { MultiSourceAnswer, ReasoningMode } from '../multiSource/types'

export type ChatMessage = {
  id: string
  role: 'user' | 'assistant'
  content: string
  timestamps?: { seconds: number; label: string }[]
  sections?: { heading: string; anchorId?: string }[]
  posts?: { id: string; label: string }[]
  projectName?: string
  projectMemoryStatus?: AskProjectContext['memoryStatus']
  emailClassifications?: import('../skills/gmail').EmailClassification[]
  multiSource?: MultiSourceAnswer
}

export type AskSource =
  | { kind: 'context' }
  | { kind: 'x'; document: XThreadDocument; analysis?: XAnalysis }
  | { kind: 'product'; document: ProductDocument; analysis?: ProductAnalysis; comparison?: ProductComparison }
  | {
    kind: 'youtube'
    videoId: string
    title: string
    channel?: string
    description?: string
    segments: TranscriptSegment[]
    durationSeconds?: number
    analysis?: VideoAnalysis
  }
  | {
    kind: 'webpage'
    url: string
    title: string
    description?: string
    mainText: string
    articleText?: string
    headings: { level: 1 | 2 | 3; text: string }[]
    metadata?: Record<string, string>
    isArticle?: boolean
    sections?: { heading?: string; text: string; anchorId?: string }[]
    articleAnalysis?: ArticleAnalysis
  }

export type AskRequest = {
  selectionContext?: import('../selection/types').SelectionContext
  contextPackage?: AskContextPackage
  projectContext?: AskProjectContext
  question: string
  source: AskSource
  history?: Pick<ChatMessage, 'role' | 'content'>[]
  reasoningMode?: ReasoningMode
  unavailableSourceIds?: string[]
}

export type AskAnswer = {
  content: string
  timestamps: { seconds: number; label: string }[]
  sections?: { heading: string; anchorId?: string }[]
  posts?: { id: string; label: string }[]
  multiSource?: MultiSourceAnswer
}

export type AskResponse =
  | { ok: true; answer: AskAnswer }
  | { ok: false; error: { code: AnalysisErrorCode; message: string } }
