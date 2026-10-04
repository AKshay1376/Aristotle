import type { TranscriptSegment } from '../types/youtube'

export interface VideoAnalysis {
  tldr: string
  keyIdeas: { title: string; explanation: string; timestamp?: number }[]
  frameworks: { name: string; explanation: string; timestamp?: number }[]
  claims: { claim: string; context?: string; timestamp?: number }[]
  actionItems: { action: string; reason?: string; timestamp?: number }[]
  highlights: { title: string; explanation: string; timestamp: number }[]
}

export interface AnalyzeVideoRequest {
  videoId: string
  title: string
  channel?: string
  description?: string
  segments: TranscriptSegment[]
  durationSeconds?: number
  requestId?: string
}

export type VideoAnalysisProgress = { stage: 'preparing' | 'analyzing' | 'combining'; completed: number; total: number }

export type AnalysisErrorCode =
  | 'unsupported_page'
  | 'transcript_unavailable'
  | 'backend_unavailable'
  | 'server_error'
  | 'request_timeout'
  | 'network_error'
  | 'malformed_response'
  | 'provider_unavailable'
  | 'provider_request_invalid'
  | 'invalid_api_key'
  | 'model_unavailable'
  | 'rate_limited'
  | 'analysis_failed'
  | 'context_limit'

export type VideoAnalysisState =
  | { status: 'idle' }
  | { status: 'loading'; videoId: string; progress?: VideoAnalysisProgress }
  | { status: 'ready'; videoId: string; analysis: VideoAnalysis }
  | { status: 'error'; videoId?: string; code: AnalysisErrorCode; message: string }

export type AnalyzeVideoResponse =
  | { ok: true; analysis: VideoAnalysis; generation?: { provider: string; model: string } }
  | { ok: false; error: { code: AnalysisErrorCode; message: string } }
