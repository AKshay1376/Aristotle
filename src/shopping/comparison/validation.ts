import type { ProductDocument, ProductPrice } from '../types'
import { compareProducts } from './matching'
import { safeListingUrl } from './normalize'
import { productSearchQuery } from './query'
import type { ProductCandidate, ProductComparison } from './types'

const record = (value: unknown): Record<string, unknown> | undefined =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined
const text = (value: unknown, max: number): string | undefined =>
  typeof value === 'string' && value.length <= max ? value.replace(/\s+/g, ' ').trim() || undefined : undefined
const price = (value: unknown): ProductPrice | undefined | false => {
  if (value === undefined) return undefined
  const data = record(value)
  if (!data || typeof data.amount !== 'number' || !Number.isFinite(data.amount) || data.amount < 0) return false
  const display = text(data.display, 100), currency = data.currency === undefined ? undefined : text(data.currency, 12)
  if (!display || (data.currency !== undefined && (!currency || !/^[A-Z]{3}$/.test(currency)))) return false
  return { amount: data.amount, display, ...(currency ? { currency } : {}) }
}
export function validateProductCandidate(value: unknown): ProductCandidate | undefined {
  const data = record(value)
  if (!data) return undefined
  const id = text(data.id, 2_048), retailer = text(data.retailer, 120), title = text(data.title, 500)
  const url = safeListingUrl(data.url), current = price(data.price), original = price(data.originalPrice)
  if (!id || !retailer || !title || !url || current === false || original === false ||
    typeof data.extractedAt !== 'number' || !Number.isFinite(data.extractedAt) ||
    !text(data.sourceProvider, 120)) return undefined
  const variants: Record<string, string> = {}
  const entries = record(data.variants)
  if (!entries || Object.keys(entries).length > 20) return undefined
  for (const [key, entry] of Object.entries(entries)) {
    const name = text(key, 60), value = text(entry, 120)
    if (!name || !value) return undefined
    variants[name.toLowerCase()] = value
  }
  const optional = ['brand', 'model', 'sku', 'availability', 'seller', 'category', 'description'] as const
  const values: Record<string, string> = {}
  for (const key of optional) {
    if (data[key] === undefined) continue
    const value = text(data[key], key === 'description' ? 1_000 : 200)
    if (!value) return undefined
    values[key] = value
  }
  const image = data.image === undefined ? undefined : safeListingUrl(data.image)
  if (data.image !== undefined && !image) return undefined
  const rating = data.rating, reviewCount = data.reviewCount
  if (rating !== undefined && (typeof rating !== 'number' || rating < 0 || rating > 5)) return undefined
  if (reviewCount !== undefined && (typeof reviewCount !== 'number' || reviewCount < 0 || reviewCount > 100_000_000)) return undefined
  const features = data.features === undefined ? undefined : data.features
  if (features !== undefined && (!Array.isArray(features) || features.length > 20 ||
    features.some((item) => !text(item, 200)))) return undefined
  const specifications = data.specifications === undefined ? undefined : data.specifications
  if (specifications !== undefined && (!Array.isArray(specifications) || specifications.length > 40 ||
    specifications.some((item) => !record(item) || !text(item.name, 120) || !text(item.value, 300)))) return undefined
  return { id, retailer, title, url, variants, extractedAt: data.extractedAt,
    sourceProvider: text(data.sourceProvider, 120)!, ...values,
    ...(current ? { price: current } : {}), ...(original ? { originalPrice: original } : {}),
    ...(image ? { image } : {}), ...(features ? { features: features as string[] } : {}),
    ...(specifications ? { specifications: specifications as { name: string; value: string }[] } : {}),
    ...(rating !== undefined ? { rating: rating as number } : {}),
    ...(reviewCount !== undefined ? { reviewCount: reviewCount as number } : {}) }
}

export function validateProductComparison(value: unknown, current: ProductDocument): ProductComparison | undefined {
  const data = record(value)
  if (!data || record(data.currentProduct)?.sourceId !== current.sourceId ||
    data.queryIdentity !== productSearchQuery(current).identity || !text(data.provider, 120) ||
    !Array.isArray(data.matches) || data.matches.length > 12 ||
    typeof data.comparedAt !== 'number' || !Number.isFinite(data.comparedAt)) return undefined
  const candidates: ProductCandidate[] = []
  for (const item of data.matches) {
    const entry = record(item)
    const parsed = validateProductCandidate(entry?.candidate)
    if (!parsed) return undefined
    candidates.push(parsed)
  }
  return compareProducts(current, candidates, text(data.provider, 120)!, data.comparedAt)
}
