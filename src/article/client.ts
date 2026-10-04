import { backendFetch } from '../ai/backendTransport'
import { AnalysisClientError } from '../ai/client'
import { aiRequestHeaders } from '../ai/preferenceStore'
import { rememberGenerationIdentity } from '../ai/generationIdentity'
import type { AnalysisErrorCode } from '../ai/types'
import { validateArticleAnalysis } from './validation'
import type { AnalyzeArticleResponse, ArticleAnalysis, ArticleDocument } from './types'

const codes = new Set<AnalysisErrorCode>(['unsupported_page', 'transcript_unavailable', 'backend_unavailable',
  'server_error', 'request_timeout', 'network_error', 'malformed_response', 'provider_unavailable',
  'provider_request_invalid', 'invalid_api_key', 'model_unavailable', 'rate_limited', 'analysis_failed', 'context_limit'])

export async function requestArticleAnalysis(document: ArticleDocument, signal: AbortSignal): Promise<ArticleAnalysis> {
  const timeout = AbortSignal.timeout(300_000)
  let response: Response
  try {
    response = await backendFetch('/api/analyze-article', {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...await aiRequestHeaders() }, credentials: 'omit', redirect: 'error',
      body: JSON.stringify(document), signal: AbortSignal.any([signal, timeout]),
    })
  } catch {
    if (signal.aborted) throw new AnalysisClientError('request_timeout', 'Article analysis was cancelled.')
    if (timeout.aborted) throw new AnalysisClientError('request_timeout', 'Article analysis timed out.')
    throw new AnalysisClientError('backend_unavailable', 'Aristotle AI server is unavailable. Check the server connection and try again.')
  }
  let payload: AnalyzeArticleResponse
  try { payload = await response.json() as AnalyzeArticleResponse }
  catch { throw new AnalysisClientError('malformed_response', 'The AI server returned invalid article analysis.') }
  if (!response.ok || !payload?.ok) {
    const failure = !payload?.ok ? payload?.error : undefined
    throw new AnalysisClientError(failure && codes.has(failure.code) ? failure.code : 'analysis_failed',
      failure?.message || 'Article analysis failed.')
  }
  const analysis = validateArticleAnalysis(payload.analysis, document)
  if (!analysis) throw new AnalysisClientError('malformed_response', 'The AI server returned malformed article analysis.')
  return rememberGenerationIdentity(analysis, payload.generation)
}
