import type { ProductDocument } from '../types'
import { normalizeProductUrl } from '../identity'
import { compact, words } from './normalize'
import { inferredVariants, productSearchQuery, selectedVariantIdentity } from './query'
import type { ProductCandidate, ProductComparison, ProductMatch, ProductSearchQuery } from './types'

const STOP = new Set(['the', 'a', 'an', 'for', 'with', 'new', 'original', 'authentic', 'free', 'shipping',
  'buy', 'online', 'sale', 'discount', 'official', 'store', 'shop', 'product', 'latest', 'genuine'])
const VARIANT_KEYS = ['storage', 'size', 'color', 'pack size', 'configuration'] as const
const AUDIENCE = { kids: /\b(kids?|children|child|boys?|girls?|youth|junior|gs)\b/i,
  men: /\b(men|mens|male|adult men)\b/i, women: /\b(women|womens|female|adult women)\b/i }
const normalizeVariant = (key: string, value: string) => {
  const clean = compact(value).replace(/\s+/g, '')
  if (key === 'color') return clean.replace('grey', 'gray')
  if (key === 'size') return clean.replace(/^size/, '')
  if (key === 'pack size') return clean.replace(/(pieces|piece|pcs|pack|count)$/, '')
  return clean
}
const containsPhrase = (haystack: string, needle: string): boolean =>
  ` ${compact(haystack)} `.includes(` ${needle} `)

function audience(value: string): string | undefined {
  if (AUDIENCE.kids.test(value)) return 'kids'
  if (AUDIENCE.women.test(value)) return 'women'
  if (AUDIENCE.men.test(value)) return 'men'
  return undefined
}
function numberTokens(title: string): string[] {
  const withoutVariants = title.replace(/\b\d+(?:\.\d+)?\s*(?:GB|TB|MB|pack|pcs|pieces|count)\b/gi, '')
    .replace(/\b(?:size|uk|us|eu)\s*\d+(?:\.\d+)?\b/gi, '')
  return [...new Set(withoutVariants.match(/\b\d{1,4}\b/g) ?? [])]
}
function edition(title: string): string | undefined {
  return title.match(/\b\d{1,4}\s+(pro|max|ultra|plus|lite|mini|se)\b/i)?.[1]?.toLowerCase()
}
function similarity(a: string, b: string): number {
  const left = new Set(words(a).filter((word) => !STOP.has(word)))
  const right = new Set(words(b).filter((word) => !STOP.has(word)))
  if (!left.size || !right.size) return 0
  let common = 0
  for (const word of left) if (right.has(word)) common++
  return common / Math.max(left.size, right.size)
}
function candidateVariants(candidate: ProductCandidate): Record<string, string> {
  return { ...inferredVariants(candidate.title), ...candidate.variants }
}

export function matchProduct(query: ProductSearchQuery, current: ProductDocument, candidate: ProductCandidate):
  (ProductMatch & { matchConfidence: 'exact' | 'high' | 'possible' }) | { matchConfidence: 'rejected'; matchScore: 0; reasons: string[] } {
  const reasons: string[] = []
  const currentBrand = query.brand && compact(query.brand)
  const candidateBrand = candidate.brand && compact(candidate.brand)
  if (currentBrand && candidateBrand && currentBrand !== candidateBrand) return { matchConfidence: 'rejected', matchScore: 0,
    reasons: ['brand differs'] }
  if (currentBrand && (candidateBrand === currentBrand || containsPhrase(candidate.title, currentBrand))) reasons.push('brand exact')
  const currentModel = query.model && compact(query.model)
  const candidateModel = candidate.model && compact(candidate.model)
  if (currentModel && candidateModel && currentModel !== candidateModel) return { matchConfidence: 'rejected', matchScore: 0,
    reasons: ['model differs'] }
  if (currentModel && candidateModel === currentModel) reasons.push('model exact')
  const leftNumbers = numberTokens(current.title), rightNumbers = numberTokens(candidate.title)
  if (leftNumbers.length && rightNumbers.length && leftNumbers.some((number) => !rightNumbers.includes(number)) &&
    rightNumbers.some((number) => !leftNumbers.includes(number))) return { matchConfidence: 'rejected', matchScore: 0,
    reasons: ['model number differs'] }
  const leftEdition = edition(current.title), rightEdition = edition(candidate.title)
  if (leftNumbers.length && rightNumbers.length && leftEdition !== rightEdition && (leftEdition || rightEdition)) {
    return { matchConfidence: 'rejected', matchScore: 0, reasons: ['model edition differs'] }
  }
  const leftAudience = audience([current.title, current.category].filter(Boolean).join(' '))
  const rightAudience = audience(candidate.title)
  if (leftAudience && rightAudience && leftAudience !== rightAudience) return { matchConfidence: 'rejected', matchScore: 0,
    reasons: ['audience differs'] }
  if (leftAudience && rightAudience) reasons.push('audience exact')
  const selected = selectedVariantIdentity(current), available = candidateVariants(candidate)
  let missingVariants = 0, exactVariants = 0
  for (const key of VARIANT_KEYS) {
    const expected = selected[key], found = available[key]
    if (!expected) continue
    if (!found) { missingVariants++; reasons.push(`${key} unknown`); continue }
    if (normalizeVariant(key, expected) !== normalizeVariant(key, found)) return { matchConfidence: 'rejected', matchScore: 0,
      reasons: [`${key} differs`] }
    exactVariants++; reasons.push(`${key} exact`)
  }
  const titleScore = similarity(current.title, candidate.title)
  const brandVerified = !currentBrand || reasons.includes('brand exact')
  const modelVerified = !currentModel || reasons.includes('model exact') || containsPhrase(candidate.title, currentModel)
  const opaqueVariant = (() => {
    try {
      const params = new URL(current.url).searchParams
      return ['variant', 'variation', 'th'].some((key) => params.has(key)) &&
        !Object.keys(current.selectedVariants ?? {}).length
    } catch { return false }
  })()
  if (opaqueVariant) reasons.push('selected variant not verified')
  const skuExact = Boolean(query.sku && candidate.sku && compact(query.sku) === compact(candidate.sku))
  if (skuExact) reasons.push('SKU exact')
  if (titleScore < 0.45 && !skuExact) return { matchConfidence: 'rejected', matchScore: 0, reasons: ['title differs'] }
  reasons.push(`title similarity ${Math.round(titleScore * 100)}%`)
  const brandScore = reasons.includes('brand exact') ? 0.1 : 0
  const modelScore = reasons.includes('model exact') || (leftNumbers.length && leftNumbers.every((number) => rightNumbers.includes(number))) ? 0.1 : 0
  const variantScore = exactVariants ? Math.min(0.1, exactVariants * 0.035) : 0
  const matchScore = Math.min(1, Math.max(0, titleScore * 0.75 + brandScore + modelScore + variantScore + (skuExact ? 0.1 : 0) - missingVariants * 0.08))
  const exactTitle = compact(current.title) === compact(candidate.title)
  const matchConfidence = missingVariants || opaqueVariant || !brandVerified || !modelVerified ? 'possible' :
    (skuExact || (exactTitle && (currentBrand ? reasons.includes('brand exact') : true))) && titleScore >= 0.85 ? 'exact' :
      matchScore >= 0.68 && titleScore >= 0.58 ? 'high' : 'possible'
  return { candidate, matchScore: Math.round(matchScore * 100) / 100, matchConfidence, reasons }
}

function dedupe(matches: ProductMatch[]): ProductMatch[] {
  const seen = new Set<string>()
  return matches.filter(({ candidate }) => {
    let url: string
    try { url = normalizeProductUrl(candidate.url) } catch { return false }
    const variant = JSON.stringify(candidate.variants)
    const key = `${compact(candidate.retailer)}|${candidate.sku ? compact(candidate.sku) :
      candidate.id !== candidate.url ? compact(candidate.id) : url}|${variant}`
    if (seen.has(url) || seen.has(key)) return false
    seen.add(url); seen.add(key); return true
  })
}
function available(value: string | undefined): boolean {
  return !value || !/out.of.stock|unavailable|sold.out|not.available/i.test(value)
}

export function compareProducts(current: ProductDocument, candidates: ProductCandidate[], provider: string,
  comparedAt = Date.now()): ProductComparison {
  const query = productSearchQuery(current)
  const currentHost = new URL(current.normalizedUrl).hostname.replace(/^www\./, '')
  const ranked = candidates.slice(0, 80).flatMap((candidate) => {
    try { if (new URL(candidate.url).hostname.replace(/^www\./, '') === currentHost) return [] } catch { return [] }
    const result = matchProduct(query, current, candidate)
    return result.matchConfidence === 'rejected' ? [] : [result]
  }).sort((a, b) => b.matchScore - a.matchScore || (a.candidate.price?.amount ?? Infinity) - (b.candidate.price?.amount ?? Infinity))
  const matches = dedupe(ranked).slice(0, 12)
  const currency = current.price?.currency
  const priced = matches.filter((match) => match.matchConfidence !== 'possible' && available(match.candidate.availability) &&
    match.candidate.price && currency && match.candidate.price.currency === currency)
    .sort((a, b) => a.candidate.price!.amount - b.candidate.price!.amount)
  const cheapest = priced[0]
  const currentIsLower = cheapest && currency && current.price?.currency === currency && available(current.availability) &&
    current.price.amount <= cheapest.candidate.price!.amount
  const lowestPrice = currentIsLower && currency ? { retailer: current.retailer, amount: current.price!.amount,
    currency, url: current.normalizedUrl } : cheapest && currency ? { retailer: cheapest.candidate.retailer,
      amount: cheapest.candidate.price!.amount, currency, url: cheapest.candidate.url } : undefined
  const difference = lowestPrice && current.price && current.price.amount > lowestPrice.amount
    ? { amount: Math.round((current.price.amount - lowestPrice.amount) * 100) / 100, currency: lowestPrice.currency } : undefined
  return { currentProduct: current, provider, queryIdentity: query.identity, matches, comparedAt,
    ...(lowestPrice ? { lowestPrice } : {}), ...(difference ? { currentPriceDifference: difference } : {}) }
}
