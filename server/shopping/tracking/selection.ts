import type { ProductCandidate } from '../../../src/shopping/comparison/types'
import { matchProduct } from '../../../src/shopping/comparison/matching'
import { compact } from '../../../src/shopping/comparison/normalize'
import { productSearchQuery } from '../../../src/shopping/comparison/query'
import type { MatchConfidence, ProductMatch } from '../../../src/shopping/comparison/types'
import type { TrackedProduct } from '../../../src/shopping/tracking/types'

export type SelectedListing = ProductMatch & { matchConfidence: Exclude<MatchConfidence, 'possible'> }
const host = (value: string): string => { try { return new URL(value).hostname.replace(/^www\./, '') } catch { return '' } }
const sameRetailer = (product: TrackedProduct, candidate: ProductCandidate): boolean => {
  const sourceHost = host(product.document.normalizedUrl), candidateHost = host(candidate.url)
  return candidateHost === sourceHost || (sourceHost && candidateHost.endsWith(`.${sourceHost}`)) ||
    compact(candidate.retailer) === compact(product.document.retailer)
}
const available = (value?: string) => !value || !/out.of.stock|unavailable|sold.out|not.available/i.test(value)

export function selectListing(product: TrackedProduct, candidates: ProductCandidate[]):
  { listing?: SelectedListing; status: 'ok' | 'no_match' | 'currency_mismatch' | 'out_of_stock' } {
  const query = productSearchQuery(product.document)
  const matched = candidates.flatMap((candidate) => {
    const result = matchProduct(query, product.document, candidate)
    if (result.matchConfidence === 'rejected' || result.matchConfidence === 'possible') return []
    if (product.mode === 'same_retailer' && !sameRetailer(product, candidate)) return []
    return [result as SelectedListing]
  })
  if (!matched.length) return { status: 'no_match' }
  const priced = matched.filter((item) => item.candidate.price && item.candidate.price.amount >= 0)
  if (!priced.length) return { status: 'no_match' }
  const sameCurrency = priced.filter((item) => item.candidate.price?.currency === product.currency)
  if (!sameCurrency.length) return { status: 'currency_mismatch' }
  const inStock = sameCurrency.filter((item) => available(item.candidate.availability))
  if (!inStock.length) return { status: 'out_of_stock' }
  inStock.sort((a, b) => a.candidate.price!.amount - b.candidate.price!.amount || b.matchScore - a.matchScore)
  return { listing: inStock[0], status: 'ok' }
}
