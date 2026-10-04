import { normalizeProductUrl, productSourceId } from '../shopping/identity'
import { retailerFor, type RetailerAdapter } from '../shopping/retailers'
import type { ProductDocument, ProductPrice, ProductSpecification, ProductVariant, ShoppingPageType } from '../shopping/types'
import { isAristotleNode } from './uiIsolation'

const clean = (value: unknown, max = 500): string | undefined => typeof value === 'string'
  ? value.replace(/\s+/g, ' ').trim().slice(0, max) || undefined : undefined
const asRecord = (value: unknown): Record<string, unknown> | undefined => value && typeof value === 'object' && !Array.isArray(value)
  ? value as Record<string, unknown> : undefined
const firstRecord = (value: unknown): Record<string, unknown> | undefined => asRecord(Array.isArray(value) ? value[0] : value)
const valueText = (value: unknown, max = 500): string | undefined => clean(typeof value === 'number' ? String(value) : value, max)
const named = (value: unknown): string | undefined => valueText(value) || valueText(firstRecord(value)?.name)
const unique = (items: (string | undefined)[], max: number) => {
  const seen = new Set<string>()
  return items.filter((item): item is string => Boolean(item)).map((item) => item.trim()).filter((item) => {
    const key = item.toLowerCase(); if (seen.has(key)) return false; seen.add(key); return true
  }).slice(0, max)
}

export function parsePrice(value: unknown, currency?: unknown): ProductPrice | undefined {
  const raw = valueText(value, 100)
  if (!raw) return undefined
  const currencyText = valueText(currency, 12) || (raw.includes('₹') ? 'INR' : raw.includes('$') ? 'USD' :
    raw.includes('€') ? 'EUR' : raw.includes('£') ? 'GBP' : undefined)
  const match = raw.match(/\d+(?:[.,]\d+)*(?:\s\d{3}(?:[.,]\d+)*)*/)
  if (!match) return undefined
  let numeric = match[0].replace(/\s/g, '')
  const lastComma = numeric.lastIndexOf(','), lastDot = numeric.lastIndexOf('.')
  const last = Math.max(lastComma, lastDot)
  const decimals = last >= 0 && numeric.length - last - 1 <= 2
  if (decimals) {
    numeric = numeric.slice(0, last).replace(/[.,]/g, '') + '.' + numeric.slice(last + 1)
  } else numeric = numeric.replace(/[.,]/g, '')
  const amount = Number(numeric)
  if (!Number.isFinite(amount) || amount < 0) return undefined
  return { amount, display: raw, ...(currencyText ? { currency: currencyText } : {}) }
}

export function parseRating(value: unknown): number | undefined {
  const raw = valueText(value, 50)?.replace(',', '.')
  const match = raw?.match(/\d+(?:\.\d+)?/)
  const rating = match ? Number(match[0]) : NaN
  return Number.isFinite(rating) && rating >= 0 && rating <= 5 ? rating : undefined
}
export function parseReviewCount(value: unknown): number | undefined {
  const raw = valueText(value, 50)?.replace(/[\s,]/g, '')
  const match = raw?.match(/\d+/)
  const count = match ? Number(match[0]) : NaN
  return Number.isSafeInteger(count) && count >= 0 && count <= 100_000_000 ? count : undefined
}

export function findStructuredProduct(value: unknown, depth = 0): Record<string, unknown> | undefined {
  if (depth > 7) return undefined
  if (Array.isArray(value)) return value.map((entry) => findStructuredProduct(entry, depth + 1)).find(Boolean)
  const item = asRecord(value)
  if (!item) return undefined
  const types = Array.isArray(item['@type']) ? item['@type'] : [item['@type']]
  if (types.some((type) => typeof type === 'string' && /(?:^|\/)Product$/i.test(type))) return item
  return findStructuredProduct(item['@graph'], depth + 1) || findStructuredProduct(item.mainEntity, depth + 1)
}

function jsonLdProduct(): Record<string, unknown> | undefined {
  for (const node of [...document.querySelectorAll<HTMLScriptElement>('script[type="application/ld+json"]')].slice(0, 20)) {
    if ((node.textContent?.length ?? 0) > 200_000) continue
    try { const product = findStructuredProduct(JSON.parse(node.textContent || '')); if (product) return product } catch { /* Ignore malformed site data. */ }
  }
  return undefined
}
function meta(selector: string): string | undefined { return clean(document.querySelector<HTMLMetaElement>(selector)?.content, 2_000) }
function textAt(selectors: string[]): string | undefined {
  for (const selector of selectors) { const value = clean(document.querySelector(selector)?.textContent); if (value) return value }
  return undefined
}
function imageUrl(value: unknown): string | undefined {
  const candidate = valueText(value, 2_048) || valueText(firstRecord(value)?.url, 2_048)
  if (!candidate) return undefined
  try { const url = new URL(candidate, location.href); return ['http:', 'https:'].includes(url.protocol) ? url.href : undefined } catch { return undefined }
}
function microdataProduct(): Record<string, unknown> | undefined {
  const nodes = document.querySelectorAll('[itemscope][itemtype*="schema.org/Product" i]')
  if (nodes.length !== 1) return undefined
  const node = nodes[0]
  if (!node) return undefined
  const prop = (name: string) => {
    const item = node.querySelector<HTMLElement>(`[itemprop="${name}"]`)
    return item?.getAttribute('content') || item?.getAttribute('href') || item?.textContent?.trim()
  }
  const offers = node.querySelector('[itemprop="offers"]')
  const offer = (name: string) => offers?.querySelector<HTMLElement>(`[itemprop="${name}"]`)
  const offerValue = (name: string) => offer(name)?.getAttribute('content') || offer(name)?.textContent?.trim()
  return { name: prop('name'), description: prop('description'), brand: prop('brand'), sku: prop('sku'),
    image: prop('image'), offers: { price: offerValue('price'), priceCurrency: offerValue('priceCurrency'),
      availability: offerValue('availability') } }
}
function specsFromDom(): ProductSpecification[] {
  const specs: ProductSpecification[] = []
  for (const row of [...document.querySelectorAll('table tr, dl')].slice(0, 100)) {
    if (isAristotleNode(row)) continue
    const cells = row.matches('dl') ? [row.querySelector('dt'), row.querySelector('dd')] : [row.querySelector('th,td'), row.querySelector('td:last-child')]
    const name = clean(cells[0]?.textContent, 120), value = clean(cells[1]?.textContent, 500)
    if (name && value && name !== value && !specs.some((item) => item.name.toLowerCase() === name.toLowerCase() &&
      item.value.toLowerCase() === value.toLowerCase())) specs.push({ name, value })
    if (specs.length === 60) break
  }
  return specs
}
function variantsFromPage(structured: Record<string, unknown> | undefined): ProductVariant[] {
  const names = ['Color', 'Size', 'Storage', 'Configuration', 'Pack size'] as const
  const variants: ProductVariant[] = []
  for (const name of names) {
    const nodes = [...document.querySelectorAll(`select[name*="${name.split(' ')[0]}" i] option, [data-testid*="${name.split(' ')[0]}" i] button`)].slice(0, 50)
    const values = unique(nodes.filter((node) => !isAristotleNode(node) && !node.matches?.(':disabled') && !node.closest?.('[hidden],[aria-hidden="true"]'))
      .map((node) => clean(node.textContent, 200) || clean(node.getAttribute?.('aria-label'), 200))
      .filter((value) => value && !/^(select|choose|pick|options?)/i.test(value)), 40)
    const structuredValue = valueText(structured?.[name === 'Pack size' ? 'packSize' : name.toLowerCase()], 200)
    if (structuredValue && !values.some((value) => value.toLowerCase() === structuredValue.toLowerCase())) values.unshift(structuredValue)
    if (values.length) variants.push({ name, values })
  }
  return variants
}
function selectedVariantsFromPage(url: URL, structured: Record<string, unknown> | undefined): Record<string, string> | undefined {
  const selected: Record<string, string> = {}
  for (const [name, keys] of Object.entries({
    color: ['color', 'colour'], size: ['size'], storage: ['storage', 'capacity'],
    configuration: ['configuration', 'style'], 'pack size': ['pack', 'packsize', 'pack_size'],
  })) {
    const fromUrl = keys.map((key) => url.searchParams.get(key)).find(Boolean)
    const fromStructured = valueText(structured?.[name === 'pack size' ? 'packSize' : name], 200)
    const fromDom = [...document.querySelectorAll(`select[name*="${keys[0]}" i] option:checked, [data-testid*="${keys[0]}" i] [aria-pressed="true"], [data-testid*="${keys[0]}" i] [aria-selected="true"]`)]
      .filter((node) => !isAristotleNode(node))
      .map((node) => clean(node.textContent, 200) || clean(node.getAttribute('aria-label'), 200)).find(Boolean)
    const value = clean(fromUrl || fromDom || fromStructured, 200)
    if (value) selected[name] = value
  }
  return Object.keys(selected).length ? selected : undefined
}
function detectedKind(url: URL, hasProduct: boolean, adapter?: RetailerAdapter): ShoppingPageType | undefined {
  if (hasProduct) return 'ecommerce_product'
  const commercePath = /\/(shop|store|products?|collections?|catalog|category|cart|checkout)(\/|$)/i.test(url.pathname)
  const productCards = document.querySelectorAll('[itemtype*="schema.org/Product" i], [data-testid*="product-card" i]').length
  if (!adapter && !commercePath && productCards < 2) return undefined
  if (/\/search(?:\/|$)|\/s(?:\/|$)/i.test(url.pathname) || url.searchParams.has('q') || url.searchParams.has('k') || url.searchParams.has('query')) return 'ecommerce_search'
  if (/\/collections?\/|\/category\/|\/catalog\/|\/c\//i.test(url.pathname) ||
    productCards > 1) return 'ecommerce_listing'
  return 'ecommerce_other'
}

function canonicalProductUrl(current: URL): string {
  const href = document.querySelector<HTMLLinkElement>('link[rel~="canonical"]')?.href
  if (!href) return normalizeProductUrl(current.href)
  try {
    const canonical = new URL(href, current.href)
    if (!['http:', 'https:'].includes(canonical.protocol) || canonical.hostname !== current.hostname) return normalizeProductUrl(current.href)
    // Canonical links frequently omit the selected variant. Keep only variant-affecting query values from the live URL.
    for (const [key, value] of current.searchParams) {
      if (/^(variant|variation|color|colour|size|storage|capacity|model|configuration|style|sku|asin|pid|iid|th)$/i.test(key)) canonical.searchParams.set(key, value)
    }
    return normalizeProductUrl(canonical.href)
  } catch { return normalizeProductUrl(current.href) }
}

export function extractProduct(): { kind: ShoppingPageType; product?: ProductDocument } | undefined {
  const url = new URL(location.href)
  const adapter = retailerFor(url.hostname.toLowerCase())
  const structured = jsonLdProduct() || microdataProduct()
  const offer = firstRecord(structured?.offers)
  const ogProduct = /product/i.test(meta('meta[property="og:type"]') || '')
  const genericProductPath = /\/(?:products?|item|p)\/[^/]+/i.test(url.pathname)
  const title = named(structured?.name) || meta('meta[property="product:name"]') ||
    (adapter ? textAt(adapter.title) : undefined) ||
    (ogProduct || genericProductPath ? meta('meta[property="og:title"]') || textAt(['main h1', 'h1']) : undefined)
  const price = parsePrice(offer?.price ?? offer?.lowPrice ?? meta('meta[property="product:price:amount"]') ??
    meta('meta[itemprop="price"]') ?? (adapter ? textAt(adapter.price) : undefined) ??
    (genericProductPath ? textAt(['[itemprop="price"]', '[data-testid*="price" i]', '[class*="product-price" i]']) : undefined),
  offer?.priceCurrency ?? meta('meta[property="product:price:currency"]') ?? meta('meta[itemprop="priceCurrency"]'))
  const structuredEvidence = Boolean(structured && (price || structured.sku || structured.productID || structured.mpn ||
    structured.image || offer?.availability))
  const ogEvidence = price || meta('meta[property="og:image"]') || meta('meta[property="product:availability"]') ||
    meta('meta[property="product:retailer_item_id"]')
  const hasProduct = Boolean(title && (structuredEvidence || (ogProduct && ogEvidence) ||
    (genericProductPath && price && (meta('meta[property="og:image"]') || document.querySelector('main img'))) ||
    (adapter?.productPath.test(url.pathname) && (price || meta('meta[property="og:image"]') ||
      (adapter.sku && adapter.sku.test(url.pathname)) || textAt(adapter.availability)))))
  const kind = detectedKind(url, hasProduct, adapter)
  if (!kind) return undefined
  if (!hasProduct || !title) return { kind }
  const sku = valueText(structured?.sku || structured?.productID || structured?.mpn ||
    meta('meta[property="product:retailer_item_id"]') || adapter?.sku?.exec(url.pathname)?.[1], 120)
  const normalizedUrl = canonicalProductUrl(url)
  const rating = parseRating(firstRecord(structured?.aggregateRating)?.ratingValue ??
    meta('meta[itemprop="ratingValue"]') ?? meta('meta[property="product:rating:value"]'))
  const reviewCount = parseReviewCount(firstRecord(structured?.aggregateRating)?.reviewCount ??
    firstRecord(structured?.aggregateRating)?.ratingCount ?? meta('meta[itemprop="reviewCount"]'))
  const priceSpecifications = Array.isArray(offer?.priceSpecification) ? offer.priceSpecification : [offer?.priceSpecification]
  const listPrice = priceSpecifications.map(firstRecord).find((entry) =>
    /list|strikethrough|regular|original/i.test(valueText(entry?.priceType) || ''))
  const originalPrice = parsePrice(listPrice?.price ??
    (adapter ? textAt(adapter.originalPrice) : undefined), price?.currency)
  const additional = Array.isArray(structured?.additionalProperty) ? structured.additionalProperty : []
  const specifications = additional.slice(0, 60).flatMap((item) => {
    const entry = asRecord(item), name = named(entry?.name), value = valueText(entry?.value)
    return name && value ? [{ name, value }] : []
  }).filter((entry, index, all) => all.findIndex((candidate) => candidate.name.toLowerCase() === entry.name.toLowerCase() &&
    candidate.value.toLowerCase() === entry.value.toLowerCase()) === index)
  const images = unique((Array.isArray(structured?.image) ? structured.image : [structured?.image]).map(imageUrl)
    .concat([imageUrl(meta('meta[property="og:image"]'))]), 12)
  const variants = variantsFromPage(structured)
  const selectedVariants = selectedVariantsFromPage(url, structured)
  const features = unique((Array.isArray(structured?.featureList) ? structured.featureList : [structured?.featureList])
    .map((item) => valueText(item, 500)).concat([...document.querySelectorAll('[data-feature], #feature-bullets li')]
      .slice(0, 30).map((node) => clean(node.textContent, 500))), 40)
  const description = valueText(structured?.description, 8_000) || meta('meta[name="description"]')
  const rawAvailability = valueText(offer?.availability || meta('meta[property="product:availability"]') ||
    meta('meta[itemprop="availability"]') || (adapter ? textAt(adapter.availability) : undefined), 120)
  const availability = rawAvailability?.split('/').at(-1)?.replace(/([a-z])([A-Z])/g, '$1 $2')
  return { kind, product: {
    sourceId: productSourceId(url.hostname.replace(/^www\./, ''), normalizedUrl, sku),
    url: location.href, normalizedUrl, retailer: adapter?.name || url.hostname.replace(/^www\./, ''), title,
    features, specifications: specifications.length ? specifications : specsFromDom(), variants,
    ...(selectedVariants ? { selectedVariants } : {}), images,
    extractedAt: Date.now(), ...(named(structured?.brand) ? { brand: named(structured?.brand) } : {}),
    ...(price ? { price } : {}), ...(price && originalPrice && originalPrice.amount > price.amount ? { originalPrice } : {}),
    ...(availability ? { availability } : {}),
    ...(sku ? { sku } : {}), ...(valueText(structured?.model) ? { model: valueText(structured?.model) } : {}),
    ...(rating !== undefined ? { rating } : {}),
    ...(reviewCount !== undefined ? { reviewCount } : {}),
    ...(description ? { description } : {}), ...(valueText(structured?.category) ? { category: valueText(structured?.category) } : {}),
    ...(named(offer?.seller) ? { seller: named(offer?.seller) } : {}),
  } }
}
