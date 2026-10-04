import { backendFetch } from '../ai/backendTransport'
import { AnalysisClientError } from '../ai/client'
import { aiRequestHeaders } from '../ai/preferenceStore'
import { rememberGenerationIdentity } from '../ai/generationIdentity'
import type { AnalyzeProductResponse, ProductAnalysis, ProductDocument } from './types'
import { validateProductAnalysis } from './validation'

export async function requestProductAnalysis(document: ProductDocument, signal: AbortSignal): Promise<ProductAnalysis> {
  const timeout = AbortSignal.timeout(300_000)
  let response: Response
  try {
    response = await backendFetch('/api/analyze-product', {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...await aiRequestHeaders() }, credentials: 'omit', redirect: 'error',
      body: JSON.stringify(document), signal: AbortSignal.any([signal, timeout]),
    })
  } catch {
    if (signal.aborted) throw new AnalysisClientError('request_timeout', 'Product analysis was cancelled.')
    if (timeout.aborted) throw new AnalysisClientError('request_timeout', 'Product analysis timed out.')
    throw new AnalysisClientError('backend_unavailable', 'Aristotle AI server is unavailable. Check the server connection and try again.')
  }
  let payload: AnalyzeProductResponse
  try { payload = await response.json() as AnalyzeProductResponse }
  catch { throw new AnalysisClientError('malformed_response', 'The AI server returned invalid product analysis.') }
  if (!response.ok || !payload?.ok) {
    const failure = !payload?.ok ? payload?.error : undefined
    throw new AnalysisClientError(failure?.code || 'analysis_failed', failure?.message || 'Product analysis failed.')
  }
  const analysis = validateProductAnalysis(payload.analysis)
  if (!analysis) throw new AnalysisClientError('malformed_response', 'The AI server returned malformed product analysis.')
  return rememberGenerationIdentity(analysis, payload.generation)
}
