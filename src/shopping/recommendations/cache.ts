import type { NormalizedRecommendationRequest, ProductRecommendationResult } from './types'

export const RECOMMENDATION_TTL_MS = 15 * 60 * 1_000
export const recommendationCacheKey = (request: NormalizedRecommendationRequest, provider: string) =>
  `atreus_recommend_${provider}_${request.queryIdentity}`
export function freshRecommendation(result: ProductRecommendationResult,
  request: NormalizedRecommendationRequest, now = Date.now()): boolean {
  return result.queryIdentity === request.queryIdentity &&
    result.currentProduct.sourceId === request.currentProduct.sourceId &&
    result.generatedAt <= now && now - result.generatedAt < RECOMMENDATION_TTL_MS
}
