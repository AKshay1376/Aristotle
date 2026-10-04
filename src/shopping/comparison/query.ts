import type { ProductDocument } from '../types'
import { compact, tidy } from './normalize'
import type { ProductSearchQuery } from './types'

const COLORS = ['black', 'white', 'blue', 'red', 'green', 'yellow', 'pink', 'purple', 'orange', 'brown', 'grey', 'gray', 'silver', 'gold', 'beige', 'navy']
const VARIANT_NAMES = ['color', 'size', 'storage', 'configuration', 'pack size'] as const

export function inferredVariants(title: string): Record<string, string> {
  const result: Record<string, string> = {}
  const storage = title.match(/\b\d+(?:\.\d+)?\s*(?:GB|TB)\b/i)?.[0]
  const pack = title.match(/\b\d+\s*(?:pack|pcs|pieces|count)\b/i)?.[0]
  const size = title.match(/\b(?:size|uk|us|eu)\s*\d+(?:\.\d+)?\b|\b(?:XXL|XL|XS)\b/i)?.[0]
  const color = COLORS.find((name) => new RegExp(`\\b${name}\\b`, 'i').test(title))
  if (storage) result.storage = tidy(storage).toUpperCase().replace(/\s+/g, '')
  if (pack) result['pack size'] = tidy(pack)
  if (size) result.size = tidy(size).replace(/^size\s*/i, '')
  if (color) result.color = color
  return result
}

export function selectedVariantIdentity(product: ProductDocument): Record<string, string> {
  const inferred = inferredVariants(product.title)
  const selected = product.selectedVariants ?? {}
  for (const name of VARIANT_NAMES) {
    if (selected[name]) inferred[name] = tidy(selected[name])
  }
  return inferred
}

function hash(value: string): string {
  let current = 2166136261
  for (let i = 0; i < value.length; i++) current = Math.imul(current ^ value.charCodeAt(i), 16777619)
  return (current >>> 0).toString(16)
}

export function productSearchQuery(product: ProductDocument): ProductSearchQuery {
  const variants = selectedVariantIdentity(product)
  const title = tidy(product.title).slice(0, 500)
  const brand = product.brand && tidy(product.brand)
  const model = product.model && tidy(product.model)
  const sku = product.sku && tidy(product.sku)
  const category = product.category && tidy(product.category)
  const variantText = Object.values(variants).filter((value) => !compact(title).includes(compact(value))).join(' ')
  const text = `${title} ${variantText}`.trim().slice(0, 200)
  const raw = JSON.stringify([product.sourceId, title, brand, model, sku, category, variants, product.price?.currency])
  return { title, ...(brand ? { brand } : {}), ...(model ? { model } : {}), ...(sku ? { sku } : {}),
    ...(category ? { category } : {}), variants, ...(product.price?.currency ? { currency: product.price.currency } : {}),
    text, identity: hash(raw) }
}
