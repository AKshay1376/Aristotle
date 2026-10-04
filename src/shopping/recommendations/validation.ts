import { validateProductCandidate } from '../comparison/validation'
import { rankRecommendations } from './ranking'
import type { NormalizedRecommendationRequest, ProductRecommendationResult } from './types'

const object = (value: unknown): Record<string, unknown> | undefined =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined

export function validateRecommendationResult(value: unknown,
  request: NormalizedRecommendationRequest): ProductRecommendationResult | undefined {
  const data = object(value)
  if (!data || data.queryIdentity !== request.queryIdentity || data.intent !== request.intent ||
    object(data.currentProduct)?.sourceId !== request.currentProduct.sourceId ||
    typeof data.provider !== 'string' || data.provider.length > 120 || !data.provider.trim() ||
    typeof data.generatedAt !== 'number' || !Number.isFinite(data.generatedAt) ||
    !Array.isArray(data.recommendations) || data.recommendations.length > 10) return undefined
  const candidates = []
  for (const entry of data.recommendations) {
    const parsed = validateProductCandidate(object(entry)?.candidate)
    if (!parsed) return undefined
    candidates.push(parsed)
  }
  // Reapply hard filters in the extension. Cached or malformed responses cannot bypass them.
  return rankRecommendations(request, candidates, data.provider, data.generatedAt)
}
