import type { ProductAnalysis, ProductDocument, ProductSpecification, ProductVariant } from './types'
import { normalizeProductUrl, productSourceId } from './identity'

const record = (value: unknown): value is Record<string, unknown> => Boolean(value && typeof value === 'object' && !Array.isArray(value))
const text = (value: unknown, max: number): string | undefined => typeof value === 'string' && value.length <= max
  ? value.replace(/\s+/g, ' ').trim() || undefined : undefined
const optional = (value: unknown, max: number) => value === undefined ? undefined : text(value, max)
const validUrl = (value: string): boolean => { try { return ['http:', 'https:'].includes(new URL(value).protocol) } catch { return false } }
function strings(value: unknown, maxItems: number, maxChars: number): string[] | undefined {
  if (!Array.isArray(value) || value.length > maxItems) return undefined
  const found: string[] = []
  for (const item of value) { const clean = text(item, maxChars); if (!clean) return undefined; if (!found.some((v) => v.toLowerCase() === clean.toLowerCase())) found.push(clean) }
  return found
}
function specifications(value: unknown): ProductSpecification[] | undefined {
  if (!Array.isArray(value) || value.length > 80) return undefined
  const found: ProductSpecification[] = []
  for (const item of value) {
    if (!record(item)) return undefined
    const name = text(item.name, 120), entry = text(item.value, 500)
    if (!name || !entry) return undefined
    if (!found.some((v) => v.name.toLowerCase() === name.toLowerCase() && v.value.toLowerCase() === entry.toLowerCase())) found.push({ name, value: entry })
  }
  return found
}
function variants(value: unknown): ProductVariant[] | undefined {
  if (!Array.isArray(value) || value.length > 12) return undefined
  const found: ProductVariant[] = []
  for (const item of value) {
    if (!record(item)) return undefined
    const name = text(item.name, 100), values = strings(item.values, 50, 200)
    if (!name || !values) return undefined
    if (values.length) found.push({ name, values })
  }
  return found
}
function selectedVariants(value: unknown): Record<string, string> | undefined | false {
  if (value === undefined) return undefined
  if (!record(value) || Object.keys(value).length > 12) return false
  const selected: Record<string, string> = {}
  for (const [key, entry] of Object.entries(value)) {
    const name = text(key, 100), choice = text(entry, 200)
    if (!name || !choice) return false
    selected[name.toLowerCase()] = choice
  }
  return selected
}
function insights(value: unknown, maxItems: number): { title: string; explanation: string }[] | undefined {
  if (!Array.isArray(value) || value.length > maxItems) return undefined
  const found: { title: string; explanation: string }[] = []
  for (const item of value) {
    if (!record(item)) return undefined
    const title = text(item.title, 180), explanation = text(item.explanation, 800)
    if (!title || !explanation) return undefined
    if (!found.some((entry) => entry.title.toLowerCase() === title.toLowerCase())) found.push({ title, explanation })
  }
  return found
}
function price(value: unknown) {
  if (value === undefined) return undefined
  if (!record(value) || typeof value.amount !== 'number' || !Number.isFinite(value.amount) || value.amount < 0) return false
  const display = text(value.display, 100), currency = optional(value.currency, 12)
  return display && (value.currency === undefined || currency) ? { amount: value.amount, display, ...(currency ? { currency } : {}) } : false
}
export function validateProductDocument(value: unknown): ProductDocument | undefined {
  if (!record(value)) return undefined
  const sourceId = text(value.sourceId, 2_500), url = text(value.url, 2_048), normalizedUrl = text(value.normalizedUrl, 2_048)
  const retailer = text(value.retailer, 120), title = text(value.title, 500)
  const brand = optional(value.brand, 200), availability = optional(value.availability, 120)
  const sku = optional(value.sku, 120), model = optional(value.model, 200)
  const description = optional(value.description, 10_000), category = optional(value.category, 300), seller = optional(value.seller, 200)
  const currentPrice = price(value.price), originalPrice = price(value.originalPrice)
  const features = strings(value.features, 60, 500), productVariants = variants(value.variants), images = strings(value.images, 20, 2_048)
  const selected = selectedVariants(value.selectedVariants)
  const specs = specifications(value.specifications)
  if (!sourceId || !url || !normalizedUrl || !validUrl(url) || !validUrl(normalizedUrl) || !retailer || !title ||
    !features || !productVariants || !images || !specs || selected === false || currentPrice === false || originalPrice === false ||
    [brand, availability, sku, model, description, category, seller].some((v, i) => v === undefined &&
      [value.brand, value.availability, value.sku, value.model, value.description, value.category, value.seller][i] !== undefined) ||
    typeof value.extractedAt !== 'number' || !Number.isFinite(value.extractedAt) || value.extractedAt <= 0) return undefined
  const host = new URL(url).hostname.replace(/^www\./, '')
  if (normalizeProductUrl(normalizedUrl) !== normalizedUrl || productSourceId(host, normalizedUrl, sku) !== sourceId) return undefined
  if (value.rating !== undefined && (typeof value.rating !== 'number' || value.rating < 0 || value.rating > 5)) return undefined
  if (value.reviewCount !== undefined && (typeof value.reviewCount !== 'number' || value.reviewCount < 0 || value.reviewCount > 100_000_000)) return undefined
  return { sourceId, url, normalizedUrl, retailer, title, features, specifications: specs, variants: productVariants,
    ...(selected ? { selectedVariants: selected } : {}), images,
    extractedAt: value.extractedAt, ...(brand ? { brand } : {}), ...(currentPrice ? { price: currentPrice } : {}),
    ...(originalPrice ? { originalPrice } : {}), ...(availability ? { availability } : {}), ...(sku ? { sku } : {}),
    ...(model ? { model } : {}), ...(description ? { description } : {}), ...(category ? { category } : {}),
    ...(seller ? { seller } : {}), ...(value.rating !== undefined ? { rating: value.rating as number } : {}),
    ...(value.reviewCount !== undefined ? { reviewCount: value.reviewCount as number } : {}) }
}
export function validateProductAnalysis(value: unknown): ProductAnalysis | undefined {
  if (!record(value)) return undefined
  const overview = text(value.overview, 2_000)
  const strengths = insights(value.strengths, 12), considerations = insights(value.considerations, 12)
  const bestFor = strings(value.bestFor, 10, 300), notIdealFor = strings(value.notIdealFor, 10, 300)
  const keySpecifications = specifications(value.keySpecifications)
  const valueNotes = insights(value.valueNotes, 10), questionsBeforeBuying = strings(value.questionsBeforeBuying, 10, 300)
  return overview && strengths && considerations && bestFor && notIdealFor && keySpecifications && valueNotes && questionsBeforeBuying
    ? { overview, strengths, considerations, bestFor, notIdealFor, keySpecifications, valueNotes, questionsBeforeBuying } : undefined
}
