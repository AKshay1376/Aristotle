import type { AnalysisErrorCode } from '../../ai/types'
import type { ProductDocument, ProductPrice } from '../types'

export type MatchConfidence = 'exact' | 'high' | 'possible'
export interface ProductSearchQuery {
  title: string
  brand?: string
  model?: string
  sku?: string
  category?: string
  variants: Record<string, string>
  currency?: string
  text: string
  identity: string
}
export interface ProductCandidate {
  id: string
  retailer: string
  title: string
  url: string
  brand?: string
  model?: string
  sku?: string
  price?: ProductPrice
  originalPrice?: ProductPrice
  availability?: string
  seller?: string
  rating?: number
  reviewCount?: number
  variants: Record<string, string>
  image?: string
  category?: string
  description?: string
  features?: string[]
  specifications?: { name: string; value: string }[]
  extractedAt: number
  sourceProvider: string
}
export interface ProductMatch {
  candidate: ProductCandidate
  matchScore: number
  matchConfidence: MatchConfidence
  reasons: string[]
}
export interface ProductComparison {
  currentProduct: ProductDocument
  provider: string
  queryIdentity: string
  matches: ProductMatch[]
  lowestPrice?: { retailer: string; amount: number; currency: string; url: string }
  currentPriceDifference?: { amount: number; currency: string }
  comparedAt: number
}
export type CompareProductResponse =
  | { ok: true; comparison: ProductComparison }
  | { ok: false; error: { code: AnalysisErrorCode; message: string } }
export type ComparisonState =
  | { status: 'idle' }
  | { status: 'loading'; identity: string }
  | { status: 'ready'; identity: string; comparison: ProductComparison }
  | { status: 'error'; identity: string; code: AnalysisErrorCode; message: string }
