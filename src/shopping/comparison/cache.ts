import { productContentIdentity } from '../identity'
import type { ProductDocument } from '../types'
import { productSearchQuery } from './query'
import type { ProductComparison } from './types'

export const COMPARISON_TTL_MS = 15 * 60 * 1_000
export const comparisonCacheKey = (document: ProductDocument, provider: string) =>
  `atreus_compare_${provider}_${productContentIdentity(document)}_${productSearchQuery(document).identity}`

export function isFreshComparison(comparison: ProductComparison, document: ProductDocument,
  now = Date.now()): boolean {
  return comparison.currentProduct.sourceId === document.sourceId &&
    comparison.queryIdentity === productSearchQuery(document).identity &&
    comparison.comparedAt <= now && now - comparison.comparedAt < COMPARISON_TTL_MS
}
