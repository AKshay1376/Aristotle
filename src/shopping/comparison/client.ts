import { backendFetch } from '../../ai/backendTransport'
import { AnalysisClientError } from '../../ai/client'
import type { ProductDocument } from '../types'
import { validateProductComparison } from './validation'
import type { CompareProductResponse, ProductComparison } from './types'

export async function requestProductComparison(document: ProductDocument, signal: AbortSignal): Promise<ProductComparison> {
  const timeout = AbortSignal.timeout(45_000)
  let response: Response
  try {
    response = await backendFetch('/api/compare-product', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'omit', redirect: 'error',
      body: JSON.stringify(document), signal: AbortSignal.any([signal, timeout]),
    })
  } catch {
    if (timeout.aborted || signal.aborted) throw new AnalysisClientError('request_timeout', 'Product comparison timed out.')
    throw new AnalysisClientError('backend_unavailable', 'Aristotle server is offline. Check the server connection and try again.')
  }
  let payload: CompareProductResponse
  try { payload = await response.json() as CompareProductResponse }
  catch { throw new AnalysisClientError('malformed_response', 'Product comparison returned an invalid response.') }
  if (!response.ok || !payload?.ok) {
    const failure = !payload?.ok ? payload?.error : undefined
    throw new AnalysisClientError(failure?.code ?? 'provider_unavailable', failure?.message ?? 'Product comparison is unavailable.')
  }
  const comparison = validateProductComparison(payload.comparison, document)
  if (!comparison) throw new AnalysisClientError('malformed_response', 'Product comparison returned malformed listings.')
  return comparison
}
