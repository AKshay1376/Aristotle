import type { ProductDocument } from '../../src/shopping/types'
import { compareProducts } from '../../src/shopping/comparison/matching'
import type { ProductComparison } from '../../src/shopping/comparison/types'
import type { ProductSearchProvider } from './providers/types'
import { productSearchQuery } from '../../src/shopping/comparison/query'

export async function compareProduct(document: ProductDocument, provider: ProductSearchProvider,
  signal: AbortSignal): Promise<ProductComparison> {
  const candidates = await provider.search(productSearchQuery(document), document, signal)
  return compareProducts(document, candidates, provider.name)
}
