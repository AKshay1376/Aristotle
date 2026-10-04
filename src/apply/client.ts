import { backendFetch } from '../ai/backendTransport'
import { AnalysisClientError } from '../ai/client'
import { aiRequestHeaders } from '../ai/preferenceStore'
import type { AnalysisErrorCode } from '../ai/types'
import { validateAppliedContextResult } from './validation'
import type { AppliedContextResult, ApplyRequest, ApplyResponse } from './types'

const codes = new Set<AnalysisErrorCode>([
  'unsupported_page', 'transcript_unavailable', 'backend_unavailable', 'server_error', 'request_timeout',
  'network_error', 'malformed_response', 'provider_unavailable', 'provider_request_invalid', 'invalid_api_key',
  'model_unavailable', 'rate_limited', 'analysis_failed', 'context_limit',
])

export async function requestApply(input: ApplyRequest, signal: AbortSignal): Promise<AppliedContextResult> {
  const timeout = AbortSignal.timeout(300_000)
  let response: Response
  try {
    response = await backendFetch('/api/apply', {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...await aiRequestHeaders() }, credentials: 'omit', redirect: 'error',
      body: JSON.stringify(input), signal: AbortSignal.any([signal, timeout]),
    })
  } catch {
    if (signal.aborted) throw new AnalysisClientError('request_timeout', 'The source changed before Apply finished.')
    if (timeout.aborted) throw new AnalysisClientError('request_timeout', 'Apply took too long. Try again.')
    throw new AnalysisClientError('backend_unavailable', 'Aristotle AI server is unavailable. Check the server connection and try again.')
  }
  let payload: ApplyResponse
  try { payload = await response.json() as ApplyResponse }
  catch { throw new AnalysisClientError('malformed_response', 'The AI server returned an invalid Apply response.') }
  if (!response.ok || !payload?.ok) {
    const failure = !payload?.ok ? payload?.error : undefined
    const code = failure && codes.has(failure.code) ? failure.code : 'analysis_failed'
    throw new AnalysisClientError(code, failure?.message || 'Aristotle could not apply this source.')
  }
  const result = validateAppliedContextResult(payload.result)
  if (!result) throw new AnalysisClientError('malformed_response', 'The AI server returned a malformed Apply result.')
  return result
}
