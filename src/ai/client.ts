import { backendFetch } from './backendTransport'
import type { AnalysisErrorCode, AnalyzeVideoRequest, AnalyzeVideoResponse, VideoAnalysis, VideoAnalysisProgress } from './types'
import { validateVideoAnalysis } from './validation'
import { aiRequestHeaders } from './preferenceStore'
import { GENERATION_PROVIDERS } from './providerPreferences'
import type { GenerationTask } from './providerPreferences'
import { rememberGenerationIdentity } from './generationIdentity'

const API_URL = '/api/analyze-video'
const codes = new Set<AnalysisErrorCode>([
  'unsupported_page', 'transcript_unavailable', 'backend_unavailable', 'server_error', 'request_timeout',
  'network_error', 'malformed_response', 'provider_unavailable', 'provider_request_invalid', 'invalid_api_key',
  'model_unavailable', 'rate_limited', 'analysis_failed', 'context_limit',
])

export class AnalysisClientError extends Error {
  constructor(public readonly code: AnalysisErrorCode, message: string) {
    super(message)
  }
}

export async function getBackendIdentity(signal: AbortSignal, task: GenerationTask = 'quick_summary'): Promise<string> {
  const timeout = AbortSignal.timeout(10_000)
  let response: Response
  try {
    response = await backendFetch(`/health?task=${encodeURIComponent(task)}`, {
      credentials: 'omit', redirect: 'error',
      headers: await aiRequestHeaders(),
      signal: AbortSignal.any([signal, timeout]),
    })
  } catch {
    if (signal.aborted || timeout.aborted) throw new AnalysisClientError('request_timeout', 'Aristotle AI server health check timed out.')
    throw new AnalysisClientError('backend_unavailable', 'Aristotle AI server is unavailable. Check the server connection and try again.')
  }
  if (!response.ok) throw new AnalysisClientError('backend_unavailable', 'Aristotle AI server health check failed.')
  let payload: unknown
  try {
    payload = await response.json() as unknown
  } catch {
    throw new AnalysisClientError('malformed_response', 'Aristotle AI server returned an invalid health response.')
  }
  if (!payload || typeof payload !== 'object' || !('ok' in payload) || payload.ok !== true ||
    !('provider' in payload) || !GENERATION_PROVIDERS.includes(payload.provider as typeof GENERATION_PROVIDERS[number]) ||
    !('model' in payload) || typeof payload.model !== 'string' || !payload.model.trim()) {
    throw new AnalysisClientError('malformed_response', 'Aristotle AI server returned an invalid health response.')
  }
  return `${payload.provider}:${payload.model}`
}

export async function requestVideoAnalysis(
  input: AnalyzeVideoRequest,
  signal: AbortSignal,
  onProgress?: (progress: VideoAnalysisProgress) => void,
): Promise<VideoAnalysis> {
  const timeout = AbortSignal.timeout(900_000)
  const requestId = crypto.randomUUID()
  const combinedSignal = AbortSignal.any([signal, timeout])
  const poll = async () => {
    try {
      const response = await backendFetch(`${API_URL}/progress?id=${requestId}`, { credentials: 'omit', redirect: 'error', signal: combinedSignal })
      if (!response.ok) return
      const value = await response.json() as { ok?: boolean; progress?: VideoAnalysisProgress }
      if (value.ok && value.progress && !combinedSignal.aborted) onProgress?.(value.progress)
    } catch { /* Progress is advisory; the analysis request reports errors. */ }
  }
  const interval = onProgress ? setInterval(() => { void poll() }, 1_000) : undefined
  let response: Response
  try {
    response = await backendFetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...await aiRequestHeaders() },
      credentials: 'omit', redirect: 'error',
      body: JSON.stringify({ ...input, requestId }),
      signal: combinedSignal,
    })
  } catch {
    if (timeout.aborted) throw new AnalysisClientError('request_timeout', 'Video analysis timed out.')
    if (signal.aborted) throw new AnalysisClientError('request_timeout', 'Video analysis was cancelled.')
    throw new AnalysisClientError('backend_unavailable', 'Aristotle AI server is unavailable. Check the server connection and try again.')
  } finally {
    if (interval) clearInterval(interval)
  }
  let payload: AnalyzeVideoResponse
  try {
    payload = await response.json() as AnalyzeVideoResponse
  } catch {
    throw new AnalysisClientError('malformed_response', 'The AI server returned an invalid response.')
  }
  if (!response.ok || !payload?.ok) {
    const error = !payload?.ok ? payload?.error : undefined
    const code = error && codes.has(error.code) ? error.code : 'analysis_failed'
    throw new AnalysisClientError(code, error?.message || 'Video analysis failed.')
  }
  const maxTimestamp = input.segments.reduce((max, segment) => Math.max(max, segment.start), 0)
  const analysis = validateVideoAnalysis(payload.analysis, maxTimestamp)
  if (!analysis) throw new AnalysisClientError('malformed_response', 'The AI server returned malformed analysis.')
  return rememberGenerationIdentity(analysis, payload.generation)
}
