import { backendFetch } from '../ai/backendTransport'
import { AnalysisClientError } from '../ai/client'
import { aiRequestHeaders } from '../ai/preferenceStore'
import type { AnalysisErrorCode } from '../ai/types'
import type { AskAnswer, AskRequest, AskResponse } from './types'
import { validateAskAnswer } from './validation'

const errorCodes = new Set<AnalysisErrorCode>([
  'unsupported_page', 'transcript_unavailable', 'backend_unavailable', 'server_error', 'request_timeout',
  'network_error', 'malformed_response', 'provider_unavailable', 'provider_request_invalid', 'invalid_api_key',
  'model_unavailable', 'rate_limited', 'analysis_failed', 'context_limit',
])

export async function requestAnswer(input: AskRequest, signal: AbortSignal): Promise<AskAnswer> {
  const timeout = AbortSignal.timeout(300_000)
  let response: Response
  try {
    response = await backendFetch('/api/ask', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...await aiRequestHeaders() },
      credentials: 'omit', redirect: 'error',
      body: JSON.stringify(input),
      signal: AbortSignal.any([signal, timeout]),
    })
  } catch {
    if (signal.aborted) throw new AnalysisClientError('request_timeout', 'The page changed before Aristotle could answer.')
    if (timeout.aborted) throw new AnalysisClientError('request_timeout', 'Aristotle took too long to answer.')
    throw new AnalysisClientError('backend_unavailable', 'Aristotle AI server is unavailable. Check the server connection and try again.')
  }
  let payload: AskResponse
  try {
    payload = await response.json() as AskResponse
  } catch {
    throw new AnalysisClientError('malformed_response', 'The AI server returned an invalid answer.')
  }
  if (!response.ok || !payload?.ok) {
    const failure = !payload?.ok ? payload?.error : undefined
    const code = failure && errorCodes.has(failure.code) ? failure.code : 'analysis_failed'
    throw new AnalysisClientError(code, failure?.message || 'Aristotle could not answer this question.')
  }
  const answer = validateAskAnswer(payload.answer)
  if (!answer) throw new AnalysisClientError('malformed_response', 'The AI server returned a malformed answer.')
  return answer
}
