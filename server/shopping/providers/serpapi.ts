import type { ProductDocument } from '../../../src/shopping/types'
import { matchProduct } from '../../../src/shopping/comparison/matching'
import { inferredVariants } from '../../../src/shopping/comparison/query'
import { normalizePrice, safeListingUrl } from '../../../src/shopping/comparison/normalize'
import type { ProductCandidate, ProductSearchQuery } from '../../../src/shopping/comparison/types'
import { ProviderError } from '../../providers/types'
import type { ProductSearchProvider } from './types'

const record = (value: unknown): Record<string, unknown> | undefined =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined
const string = (value: unknown, max = 500): string | undefined =>
  typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) || undefined : undefined
const items = (value: unknown): unknown[] => Array.isArray(value) ? value : []
const number = (value: unknown): number | undefined => typeof value === 'number' && Number.isFinite(value) ? value : undefined
const stringMap = (value: unknown): Record<string, string> => {
  const result: Record<string, string> = {}
  for (const [key, entry] of Object.entries(record(value) ?? {}).slice(0, 20)) {
    const name = string(key, 60), text = string(entry, 120)
    if (name && text) result[name.toLowerCase()] = text
  }
  return result
}
const specifications = (value: unknown): { name: string; value: string }[] => {
  const entries = Array.isArray(value) ? value.map(record).filter((item): item is Record<string, unknown> => Boolean(item))
    .map((item) => [item.name ?? item.title ?? item.key, item.value ?? item.text]) : Object.entries(record(value) ?? {})
  return entries.slice(0, 30).flatMap(([rawName, rawValue]) => {
    const name = string(rawName, 120), value = string(rawValue, 300)
    return name && value ? [{ name, value }] : []
  })
}
const originalPrice = (value: Record<string, unknown>, currency?: string) =>
  normalizePrice(value.extracted_old_price ?? value.old_price ?? value.original_price, currency)
const salePrice = (value: Record<string, unknown>, currency?: string) =>
  normalizePrice(value.price ?? value.base_price ?? value.extracted_price, currency)

export class SerpApiShoppingProvider implements ProductSearchProvider {
  readonly name = 'serpapi_google_shopping'
  constructor(private readonly apiKey: string, private readonly fetcher: typeof fetch = fetch) {}

  private async request(params: Record<string, string>, signal: AbortSignal): Promise<Record<string, unknown>> {
    const url = new URL('https://serpapi.com/search.json')
    for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value)
    url.searchParams.set('api_key', this.apiKey)
    const timeout = AbortSignal.timeout(20_000)
    let response: Response
    try { response = await this.fetcher(url, { signal: AbortSignal.any([signal, timeout]), redirect: 'error' }) }
    catch {
      if (timeout.aborted || signal.aborted) throw new ProviderError('request_timeout', 'Product search timed out.')
      throw new ProviderError('network_error', 'Could not reach the product search provider.')
    }
    if (!response.ok) {
      if (response.status === 401 || response.status === 403) throw new ProviderError('invalid_api_key', 'Product search API key was rejected.')
      if (response.status === 429) throw new ProviderError('rate_limited', 'Product search quota or rate limit reached.')
      if (response.status === 400) throw new ProviderError('provider_request_invalid', 'Product search request was rejected.')
      throw new ProviderError('provider_unavailable', 'Product search provider is unavailable.')
    }
    let payload: unknown
    try { payload = await response.json() as unknown }
    catch { throw new ProviderError('malformed_response', 'Product search returned invalid JSON.') }
    const data = record(payload)
    if (!data) throw new ProviderError('malformed_response', 'Product search returned an invalid result.')
    if (data.error) {
      const message = string(data.error, 200)?.toLowerCase() ?? ''
      if (/api.?key|invalid key|unauthorized/.test(message)) throw new ProviderError('invalid_api_key', 'Product search API key was rejected.')
      if (/quota|limit|credits/.test(message)) throw new ProviderError('rate_limited', 'Product search quota or rate limit reached.')
      throw new ProviderError('provider_unavailable', 'Product search provider could not complete the request.')
    }
    return data
  }

  private candidate(entry: Record<string, unknown>, url: string, current: ProductDocument,
    productTitle?: string, productVariants?: Record<string, string>): ProductCandidate | undefined {
    const title = string(entry.title) ?? productTitle
    const retailer = string(entry.source ?? entry.name, 120)
    if (!title || !retailer) return undefined
    const price = salePrice(entry, current.price?.currency)
    const old = originalPrice(entry, price?.currency ?? current.price?.currency)
    const variants = { ...inferredVariants(title), ...productVariants, ...stringMap(entry.variants) }
    const rating = number(entry.rating), reviewCount = number(entry.reviews ?? entry.review_count)
    const features = items(entry.extensions ?? entry.highlights).map((item) => string(item, 160))
      .filter((item): item is string => Boolean(item)).slice(0, 12)
    const specs = specifications(entry.specifications)
    return { id: string(entry.product_id ?? entry.seller_id ?? entry.position, 120) ?? url,
      retailer, title, url, variants, extractedAt: Date.now(), sourceProvider: this.name,
      ...(string(entry.brand, 120) ? { brand: string(entry.brand, 120) } : {}),
      ...(string(entry.model, 120) ? { model: string(entry.model, 120) } : {}),
      ...(string(entry.sku, 120) ? { sku: string(entry.sku, 120) } : {}),
      ...(string(entry.category, 160) ? { category: string(entry.category, 160) } : {}),
      ...(string(entry.description ?? entry.snippet, 500) ? { description: string(entry.description ?? entry.snippet, 500) } : {}),
      ...(features.length ? { features } : {}),
      ...(specs.length ? { specifications: specs } : {}),
      ...(price ? { price } : {}), ...(old ? { originalPrice: old } : {}),
      ...(string(entry.availability, 120) ? { availability: string(entry.availability, 120) } : {}),
      ...(string(entry.seller, 120) ? { seller: string(entry.seller, 120) } : {}),
      ...(rating !== undefined ? { rating } : {}), ...(reviewCount !== undefined ? { reviewCount } : {}),
      ...(safeListingUrl(entry.thumbnail ?? entry.image) ? { image: safeListingUrl(entry.thumbnail ?? entry.image) } : {}) }
  }

  async search(query: ProductSearchQuery, current: ProductDocument, signal: AbortSignal,
    purpose: 'comparison' | 'recommendations' = 'comparison'): Promise<ProductCandidate[]> {
    const country = current.price?.currency === 'INR' ? 'in' : current.price?.currency === 'USD' ? 'us' : undefined
    const base = { hl: 'en', ...(country ? { gl: country } : {}) }
    const shopping = await this.request({ engine: 'google_shopping', q: query.text, ...base }, signal)
    if (shopping.shopping_results !== undefined && !Array.isArray(shopping.shopping_results))
      throw new ProviderError('malformed_response', 'Product search returned malformed listings.')
    const results = items(shopping.shopping_results).slice(0, 40)
      .map(record).filter((value): value is Record<string, unknown> => Boolean(value))
    const found: ProductCandidate[] = []
    for (const entry of results) {
      const direct = safeListingUrl(entry.direct_link ?? entry.link)
      if (direct) {
        const candidate = this.candidate(entry, direct, current)
        if (candidate) found.push(candidate)
      }
    }
    // Google Shopping links often point to Google product pages. Resolve only the most plausible
    // product IDs through the provider's seller endpoint; never crawl a retailer directly.
    const plausible = results.filter((entry) => {
      const title = string(entry.title), id = string(entry.product_id, 100)
      if (!title || !id || !/^\d+$/.test(id)) return false
      const provisional = this.candidate(entry, 'https://example.com/product', current)
      return purpose === 'recommendations' ||
        (provisional && matchProduct(query, current, provisional).matchConfidence !== 'rejected')
    }).slice(0, 2)
    for (const entry of plausible) {
      const productId = String(entry.product_id)
      let product: Record<string, unknown>
      try { product = await this.request({ engine: 'google_product', product_id: productId, ...base }, signal) }
      catch (error) {
        if (error instanceof ProviderError && (error.code === 'invalid_api_key' || error.code === 'rate_limited')) throw error
        continue // One malformed or unavailable product detail must not discard direct listings.
      }
      const result = record(product.product_results) ?? {}
      const variants: Record<string, string> = {}
      for (const item of items(result.variations)) {
        const variant = record(item)
        if (variant?.selected === true) {
          const key = string(variant.name ?? variant.type, 60), value = string(variant.value, 120)
          if (key && value) variants[key.toLowerCase()] = value
        }
      }
      const sellers = record(product.sellers_results)
      for (const value of items(sellers?.online_sellers).slice(0, 30)) {
        const seller = record(value)
        if (!seller) continue
        const direct = safeListingUrl(seller.direct_link ?? seller.link)
        if (!direct) continue
        const candidate = this.candidate({ ...seller, title: string(seller.title) ?? string(result.title) ?? string(entry.title),
          source: seller.name ?? seller.source, product_id: productId,
          description: seller.description ?? result.description,
          specifications: seller.specifications ?? result.specifications,
          category: seller.category ?? result.category }, direct, current, string(result.title), variants)
        if (candidate) found.push(candidate)
      }
    }
    return found.slice(0, 80)
  }
}
