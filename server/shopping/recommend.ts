import type { ProductSearchProvider } from './providers/types'
import { normalizeRecommendationRequest, recommendationSearchQuery } from '../../src/shopping/recommendations/request'
import { rankRecommendations } from '../../src/shopping/recommendations/ranking'
import { validateProductCandidate } from '../../src/shopping/comparison/validation'
import type { RecommendationRequest } from '../../src/shopping/recommendations/types'

export async function recommendProducts(input: RecommendationRequest, provider: ProductSearchProvider,
  signal: AbortSignal) {
  const request = normalizeRecommendationRequest(input)
  const candidates = await provider.search(recommendationSearchQuery(request), request.currentProduct, signal, 'recommendations')
  if (!Array.isArray(candidates) || candidates.some((candidate) => !validateProductCandidate(candidate)))
    throw new Error('Product search returned malformed recommendations.')
  return rankRecommendations(request, candidates, provider.name)
}
