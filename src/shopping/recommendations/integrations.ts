import { normalizeProductUrl, productSourceId } from '../identity'
import { safeListingUrl } from '../comparison/normalize'
import type { ProductCandidate } from '../comparison/types'
import type { ProductDocument } from '../types'
import { profileOf } from './profile'
import type { ProductRecommendationResult, Recommendation } from './types'

export function candidateProductDocument(candidate: ProductCandidate): ProductDocument | undefined {
  const url = safeListingUrl(candidate.url)
  if (!url || !candidate.price?.currency || !Number.isFinite(candidate.price.amount)) return undefined
  const normalizedUrl = normalizeProductUrl(url)
  const host = new URL(url).hostname.replace(/^www\./, '')
  return { sourceId: productSourceId(host, normalizedUrl, candidate.sku), url, normalizedUrl,
    retailer: candidate.retailer, title: candidate.title, features: candidate.features ?? [],
    specifications: candidate.specifications ?? [],
    variants: Object.entries(candidate.variants).map(([name, value]) => ({ name, values: [value] })),
    selectedVariants: candidate.variants, images: candidate.image ? [candidate.image] : [],
    extractedAt: candidate.extractedAt, price: candidate.price,
    ...(candidate.originalPrice ? { originalPrice: candidate.originalPrice } : {}),
    ...(candidate.brand ? { brand: candidate.brand } : {}), ...(candidate.model ? { model: candidate.model } : {}),
    ...(candidate.sku ? { sku: candidate.sku } : {}), ...(candidate.category ? { category: candidate.category } : {}),
    ...(candidate.description ? { description: candidate.description } : {}),
    ...(candidate.availability ? { availability: candidate.availability } : {}),
    ...(candidate.seller ? { seller: candidate.seller } : {}),
    ...(candidate.rating !== undefined ? { rating: candidate.rating } : {}),
    ...(candidate.reviewCount !== undefined ? { reviewCount: candidate.reviewCount } : {}) }
}

export function recommendationSummary(item: Recommendation): string {
  const { candidate } = item
  return [candidate.title, `Retailer: ${candidate.retailer}`, candidate.price &&
    `Listed price: ${candidate.price.currency} ${candidate.price.amount}`,
    `Listing: ${candidate.url}`, item.reasons.length && `Why shown: ${item.reasons.join('; ')}`,
    item.tradeoffs.length && `Tradeoffs or unverified features: ${item.tradeoffs.join('; ')}`]
    .filter(Boolean).join(' · ')
}
export function recommendationResultSummary(result: ProductRecommendationResult): string {
  return [`Alternatives for ${result.currentProduct.title}`, `Intent: ${result.intent}`,
    `Constraints: ${JSON.stringify(result.constraints)}`,
    ...result.recommendations.map((item) => recommendationSummary(item))].join('\n').slice(0, 4_000)
}

export interface ComparisonRow { label: string; values: string[] }
export function recommendationComparison(current: ProductDocument, selected: Recommendation[]): ComparisonRow[] {
  const items = [current, ...selected.map((item) => item.candidate)]
  const profiles = items.map(profileOf)
  const data: ComparisonRow[] = [
    { label: 'Listed price', values: items.map((item) => item.price?.currency
      ? `${item.price.currency} ${item.price.amount.toLocaleString()}` : 'Unknown') },
    { label: 'Brand', values: items.map((item) => item.brand ?? 'Unknown') },
    { label: 'Category', values: profiles.map((item) => item.category?.replace(/_/g, ' ') ?? 'Unknown') },
    { label: 'Storage', values: profiles.map((item) => item.numeric.storageGb !== undefined
      ? `${item.numeric.storageGb}GB` : 'Unknown') },
    { label: 'Battery life', values: profiles.map((item) => item.numeric.batteryHours !== undefined
      ? `${item.numeric.batteryHours}h listed` : 'Unknown') },
    { label: 'ANC', values: profiles.map((item) => item.features.includes('anc') ? 'Listed' : 'Unknown') },
    { label: 'Rating', values: items.map((item) => item.rating !== undefined
      ? `${item.rating}/5${item.reviewCount ? ` · ${item.reviewCount.toLocaleString()} reviews` : ''}` : 'Unknown') },
  ]
  return data.filter((row) => row.label === 'Listed price' || row.values.some((value) => value !== 'Unknown'))
}

export function recommendationComparisonSummary(current: ProductDocument, selected: Recommendation[]): string {
  const columns = [current.title, ...selected.map((item) => item.candidate.title)]
  return [`Compared: ${columns.join(' vs ')}`,
    ...recommendationComparison(current, selected).map((row) => `${row.label}: ${row.values
      .map((value, index) => `${columns[index]} = ${value}`).join('; ')}`),
    'Unknown means the listing did not provide that fact.'].join('\n').slice(0, 4_000)
}
