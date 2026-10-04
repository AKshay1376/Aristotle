import type { AnalysisErrorCode } from '../../ai/types'
import type { ProductCandidate } from '../comparison/types'
import type { ProductDocument, ProductPrice } from '../types'

export type RecommendationIntent = 'similar' | 'cheaper' | 'better_value' | 'better_specs' | 'custom'
export interface RecommendationConstraints {
  maxPrice?: number
  minPrice?: number
  currency?: string
  brandInclude?: string[]
  brandExclude?: string[]
  requiredFeatures?: string[]
  preferredFeatures?: string[]
  variantRequirements?: Record<string, string>
  minStorageGb?: number
  minBatteryHours?: number
  category?: string
  maxResults?: number
}
export interface RecommendationRequest {
  currentProduct: ProductDocument
  intent: RecommendationIntent
  constraints?: RecommendationConstraints
  customPrompt?: string
}
export interface NormalizedRecommendationRequest {
  currentProduct: ProductDocument
  intent: RecommendationIntent
  constraints: RecommendationConstraints
  queryText: string
  queryIdentity: string
}
export interface ProductAttributeProfile {
  category?: string
  attributes: Record<string, string>
  features: string[]
  numeric: { storageGb?: number; batteryHours?: number }
}
export interface Recommendation {
  candidate: ProductCandidate
  reasons: string[]
  tradeoffs: string[]
  matchedFeatures: string[]
  missingPreferredFeatures: string[]
  score: number
}
export interface ProductRecommendationResult {
  intent: RecommendationIntent
  currentProduct: { sourceId: string; title: string; price?: ProductPrice }
  constraints: RecommendationConstraints
  provider: string
  queryIdentity: string
  recommendations: Recommendation[]
  generatedAt: number
}
export type RecommendProductResponse =
  | { ok: true; result: ProductRecommendationResult }
  | { ok: false; error: { code: AnalysisErrorCode; message: string } }
export type RecommendationState =
  | { status: 'idle' }
  | { status: 'loading'; identity: string }
  | { status: 'ready'; identity: string; result: ProductRecommendationResult }
  | { status: 'error'; identity: string; code: AnalysisErrorCode; message: string }
