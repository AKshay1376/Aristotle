import type { AnalysisErrorCode } from '../ai/types'

export type ShoppingPageType = 'ecommerce_product' | 'ecommerce_listing' | 'ecommerce_search' | 'ecommerce_other'
export type ProductPrice = { amount: number; currency?: string; display: string }
export type ProductSpecification = { name: string; value: string }
export type ProductVariant = { name: string; values: string[] }

export interface ProductDocument {
  sourceId: string
  url: string
  normalizedUrl: string
  retailer: string
  title: string
  brand?: string
  price?: ProductPrice
  originalPrice?: ProductPrice
  availability?: string
  sku?: string
  model?: string
  rating?: number
  reviewCount?: number
  description?: string
  features: string[]
  specifications: ProductSpecification[]
  variants: ProductVariant[]
  selectedVariants?: Record<string, string>
  images: string[]
  category?: string
  seller?: string
  extractedAt: number
}

export interface ProductAnalysis {
  overview: string
  strengths: { title: string; explanation: string }[]
  considerations: { title: string; explanation: string }[]
  bestFor: string[]
  notIdealFor: string[]
  keySpecifications: ProductSpecification[]
  valueNotes: { title: string; explanation: string }[]
  questionsBeforeBuying: string[]
}

export type ProductAnalysisState =
  | { status: 'idle' }
  | { status: 'loading'; identity: string }
  | { status: 'ready'; identity: string; analysis: ProductAnalysis }
  | { status: 'error'; identity?: string; code: AnalysisErrorCode; message: string }

export type AnalyzeProductResponse =
  | { ok: true; analysis: ProductAnalysis; generation?: { provider: string; model: string } }
  | { ok: false; error: { code: AnalysisErrorCode; message: string } }
