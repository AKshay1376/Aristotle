import { backendFetch } from '../ai/backendTransport'
import { AnalysisClientError } from '../ai/client'
import { aiRequestHeaders } from '../ai/preferenceStore'
import { rememberGenerationIdentity } from '../ai/generationIdentity'
import type { AnalysisErrorCode } from '../ai/types'
import type { AnalyzeXResponse, XAnalysis, XThreadDocument } from './types'
import { validateXAnalysis } from './validation'

const codes = new Set<AnalysisErrorCode>(['unsupported_page', 'transcript_unavailable', 'backend_unavailable',
  'server_error', 'request_timeout', 'network_error', 'malformed_response', 'provider_unavailable',
  'provider_request_invalid', 'invalid_api_key', 'model_unavailable', 'rate_limited', 'analysis_failed', 'context_limit'])

export async function requestXAnalysis(document: XThreadDocument, signal: AbortSignal): Promise<XAnalysis> {
  const timeout = AbortSignal.timeout(300_000)
  let response: Response
  try {
    response = await backendFetch('/api/analyze-x', {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...await aiRequestHeaders() }, credentials: 'omit', redirect: 'error',
      body: JSON.stringify(document), signal: AbortSignal.any([signal, timeout]),
    })
  } catch {
    if (signal.aborted) throw new AnalysisClientError('request_timeout', 'X analysis was cancelled.')
    if (timeout.aborted) throw new AnalysisClientError('request_timeout', 'X analysis timed out.')
    throw new AnalysisClientError('backend_unavailable', 'Aristotle AI server is unavailable. Check the server connection and try again.')
  }
  let payload: AnalyzeXResponse
  try { payload = await response.json() as AnalyzeXResponse }
  catch { throw new AnalysisClientError('malformed_response', 'The AI server returned invalid X analysis.') }
  if (!response.ok || !payload?.ok) {
    const failure = !payload?.ok ? payload?.error : undefined
    throw new AnalysisClientError(failure && codes.has(failure.code) ? failure.code : 'analysis_failed',
      failure?.message || 'X analysis failed.')
  }
  const analysis = validateXAnalysis(payload.analysis, document)
  if (!analysis) throw new AnalysisClientError('malformed_response', 'The AI server returned malformed X analysis.')
  return rememberGenerationIdentity(analysis, payload.generation)
}
