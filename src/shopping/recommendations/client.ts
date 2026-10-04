import { backendFetch } from '../../ai/backendTransport'
import { AnalysisClientError } from '../../ai/client'
import { validateRecommendationResult } from './validation'
import type { NormalizedRecommendationRequest, ProductRecommendationResult, RecommendProductResponse,
  RecommendationRequest } from './types'

export async function requestRecommendations(input: RecommendationRequest,
  normalized: NormalizedRecommendationRequest, signal: AbortSignal): Promise<ProductRecommendationResult> {
  const timeout = AbortSignal.timeout(70_000)
  let response: Response
  try {
    response = await backendFetch('/api/recommend-products', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'omit', redirect: 'error',
      body: JSON.stringify(input), signal: AbortSignal.any([signal, timeout]),
    })
  } catch {
    if (signal.aborted || timeout.aborted) throw new AnalysisClientError('request_timeout', 'Alternative search timed out.')
    throw new AnalysisClientError('backend_unavailable', 'Aristotle server is offline. Check the server connection and try again.')
  }
  let payload: RecommendProductResponse
  try { payload = await response.json() as RecommendProductResponse }
  catch { throw new AnalysisClientError('malformed_response', 'Alternative search returned an invalid response.') }
  if (!response.ok || !payload?.ok) {
    const failure = !payload?.ok ? payload?.error : undefined
    throw new AnalysisClientError(failure?.code ?? 'provider_unavailable', failure?.message ?? 'Alternative search is unavailable.')
  }
  const result = validateRecommendationResult(payload.result, normalized)
  if (!result) throw new AnalysisClientError('malformed_response', 'Alternative search returned invalid listings.')
  return result
}
