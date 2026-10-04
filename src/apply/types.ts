import type { AnalysisErrorCode } from '../ai/types'
import type { TranscriptSegment } from '../types/youtube'
import type { XThreadDocument } from '../x/types'
import type { ProductDocument } from '../shopping/types'
import type { ProductComparison } from '../shopping/comparison/types'

export type ApplySource = {
  sourceId: string
  type: 'youtube' | 'article' | 'webpage' | 'x' | 'product' | 'insight' | 'chat'
  title: string
  url: string
  videoId?: string
  timestamp?: number
  timestamps?: number[]
}

export interface ApplyRequest {
  projectId: string
  source: ApplySource
  sourceContent: string
  articleSections?: { heading?: string; text: string; anchorId?: string }[]
  xDocument?: XThreadDocument
  productDocument?: ProductDocument
  productComparison?: ProductComparison
  segments?: TranscriptSegment[]
  project: {
    name: string
    description?: string
    type?: string
    goals?: string[]
    context?: string
  }
  relevantSavedInsights: {
    id: string
    title: string
    content: string
    sourceTitle: string
  }[]
}

export interface AppliedContextResult {
  summary: string
  applications: { title: string; explanation: string; sourceTimestamp?: number }[]
  experiments: { title: string; action: string; reason?: string; successMetric?: string }[]
  metrics: string[]
  risksOrCaveats: { title: string; explanation: string }[]
  nextActions: { action: string; priority?: 'high' | 'medium' | 'low' }[]
}

export type ApplyResponse =
  | { ok: true; result: AppliedContextResult }
  | { ok: false; error: { code: AnalysisErrorCode; message: string } }
