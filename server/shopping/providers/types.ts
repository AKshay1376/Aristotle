import type { ProductDocument } from '../../../src/shopping/types'
import type { ProductCandidate, ProductSearchQuery } from '../../../src/shopping/comparison/types'

export interface ProductSearchProvider {
  readonly name: string
  search(query: ProductSearchQuery, current: ProductDocument, signal: AbortSignal,
    purpose?: 'comparison' | 'recommendations'): Promise<ProductCandidate[]>
}
