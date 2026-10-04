import { normalizeProductUrl } from '../identity'
import { compact } from '../comparison/normalize'
import { safeListingUrl } from '../comparison/normalize'
import type { ProductCandidate } from '../comparison/types'
import { compatibleCategory, hasFeature, profileOf } from './profile'
import type { NormalizedRecommendationRequest, ProductRecommendationResult, Recommendation } from './types'

const outOfStock = (value?: string) => /out.of.stock|unavailable|sold.out|not.available/i.test(value ?? '')
const amount = (value: number, currency: string) => `${currency} ${value.toLocaleString()}`
const brandOf = (item: ProductCandidate) => compact(item.brand ?? item.title.split(/\s+/)[0] ?? '')
const equivalent = (left: string, right: string) => compact(left) === compact(right)
const unique = (items: string[]) => [...new Set(items)].slice(0, 5)

export function rankRecommendations(request: NormalizedRecommendationRequest, candidates: ProductCandidate[],
  provider: string, generatedAt = Date.now()): ProductRecommendationResult {
  const current = request.currentProduct, source = profileOf(current), rules = request.constraints
  const currency = rules.currency ?? current.price?.currency
  const ranked: Recommendation[] = []
  for (const candidate of candidates.slice(0, 100)) {
    const url = safeListingUrl(candidate.url)
    const accessory = /^(?:replacement\s+)?(?:case|cover|sleeve|charger|cable|adapter|earpads?)\b|\b(?:case|cover|sleeve|charger|cable|adapter|earpads?)\s+for\b/i
    if (!url || !candidate.title?.trim() || !candidate.retailer?.trim() || !candidate.price ||
      !Number.isFinite(candidate.price.amount) || candidate.price.amount < 0 || !candidate.price.currency ||
      currency && candidate.price.currency !== currency || outOfStock(candidate.availability) ||
      accessory.test(candidate.title)) continue
    const profile = profileOf(candidate)
    if (!rules.category || !compatibleCategory(rules.category, profile.category)) continue
    if (normalizeProductUrl(current.normalizedUrl) === url ||
      current.sku && candidate.sku && equivalent(current.sku, candidate.sku) ||
      current.model && compact(current.model).length >= 5 && compact(candidate.title).includes(compact(current.model)) ||
      equivalent(candidate.title, current.title)) continue
    if (rules.maxPrice !== undefined && candidate.price.amount > rules.maxPrice ||
      rules.minPrice !== undefined && candidate.price.amount < rules.minPrice ||
      request.intent === 'cheaper' && (!current.price || candidate.price.amount >= current.price.amount ||
        candidate.price.currency !== current.price.currency)) continue
    const brand = brandOf(candidate)
    if (rules.brandExclude?.some((entry) => equivalent(entry, brand)) ||
      rules.brandInclude?.length && !rules.brandInclude.some((entry) => equivalent(entry, brand))) continue
    if (rules.minStorageGb !== undefined && (profile.numeric.storageGb === undefined ||
      profile.numeric.storageGb < rules.minStorageGb)) continue
    if (rules.minBatteryHours !== undefined && (profile.numeric.batteryHours === undefined ||
      profile.numeric.batteryHours < rules.minBatteryHours)) continue
    if (rules.requiredFeatures?.some((feature) => !hasFeature(profile, feature))) continue
    if (Object.entries(rules.variantRequirements ?? {}).some(([name, value]) =>
      !profile.attributes[compact(name)] || !equivalent(profile.attributes[compact(name)], value))) continue
    const matchedFeatures = source.features.filter((feature) => hasFeature(profile, feature))
    const preferred = (rules.preferredFeatures ?? []).filter((feature) => hasFeature(profile, feature))
    const missingPreferredFeatures = (rules.preferredFeatures ?? []).filter((feature) => !hasFeature(profile, feature))
    const priceDelta = current.price?.currency === candidate.price.currency
      ? current.price.amount - candidate.price.amount : undefined
    const storageGain = source.numeric.storageGb !== undefined && profile.numeric.storageGb !== undefined
      ? profile.numeric.storageGb - source.numeric.storageGb : undefined
    const batteryGain = source.numeric.batteryHours !== undefined && profile.numeric.batteryHours !== undefined
      ? profile.numeric.batteryHours - source.numeric.batteryHours : undefined
    const featureGain = profile.features.filter((feature) => !source.features.includes(feature)).length
    if (request.intent === 'better_specs' && !(storageGain && storageGain > 0 || batteryGain && batteryGain > 0 || featureGain > 0)) continue
    if (request.intent === 'better_value' && priceDelta !== undefined && priceDelta < 0 &&
      !(storageGain && storageGain > 0 || batteryGain && batteryGain > 0 || featureGain > 0)) continue
    const reasons = [`Same product category: ${profile.category!.replace(/_/g, ' ')}`,
      ...matchedFeatures.slice(0, 2).map((feature) => `Listed ${feature}`),
      ...preferred.slice(0, 2).map((feature) => `Preferred: ${feature}`),
      ...(priceDelta !== undefined && priceDelta > 0 ? [`Lower listed price by ${amount(priceDelta, candidate.price.currency)}`] : []),
      ...(rules.minStorageGb !== undefined ? [`Listed storage: ${profile.numeric.storageGb}GB`] : []),
      ...(rules.minBatteryHours !== undefined ? [`Listed battery life: ${profile.numeric.batteryHours}h`] : [])]
    const tradeoffs = [
      ...(priceDelta !== undefined && priceDelta < 0 ? [`Higher listed price by ${amount(-priceDelta, candidate.price.currency)}`] : []),
      ...(storageGain !== undefined && storageGain < 0 ? [`Less listed storage: ${profile.numeric.storageGb}GB vs ${source.numeric.storageGb}GB`] : []),
      ...(batteryGain !== undefined && batteryGain < 0 ? [`Shorter listed battery life: ${profile.numeric.batteryHours}h vs ${source.numeric.batteryHours}h`] : []),
      ...(current.brand && candidate.brand && !equivalent(current.brand, candidate.brand) ? [`Different brand: ${candidate.brand}`] : []),
      ...missingPreferredFeatures.slice(0, 2).map((feature) => `${feature} not confirmed in listing`),
    ]
    const priceScore = priceDelta === undefined || !current.price?.amount ? 0 :
      Math.max(-10, Math.min(18, priceDelta / current.price.amount * 50))
    const reviewScore = candidate.rating && candidate.reviewCount ? Math.min(8,
      candidate.rating / 5 * Math.log10(candidate.reviewCount + 1) * 2) : 0
    const score = 50 + matchedFeatures.length * 5 + preferred.length * 6 +
      (storageGain && storageGain > 0 ? 6 : 0) + (batteryGain && batteryGain > 0 ? 6 : 0) +
      priceScore + reviewScore - missingPreferredFeatures.length * 2
    ranked.push({ candidate: { ...candidate, url }, reasons: unique(reasons), tradeoffs: unique(tradeoffs),
      matchedFeatures, missingPreferredFeatures, score: Math.round(score * 10) / 10 })
  }
  ranked.sort((a, b) => b.score - a.score || (a.candidate.price?.amount ?? Infinity) - (b.candidate.price?.amount ?? Infinity))
  const seenUrls = new Set<string>(), seenProducts = new Set<string>()
  const distinct = ranked.filter(({ candidate }) => {
    const key = `${brandOf(candidate)}|${compact(candidate.title)}|${JSON.stringify(candidate.variants)}`
    if (seenUrls.has(candidate.url) || seenProducts.has(key)) return false
    seenUrls.add(candidate.url); seenProducts.add(key)
    return true
  })
  return { intent: request.intent, currentProduct: { sourceId: current.sourceId, title: current.title,
      ...(current.price ? { price: current.price } : {}) }, constraints: request.constraints,
    provider, queryIdentity: request.queryIdentity,
    recommendations: distinct.slice(0, rules.maxResults ?? 5), generatedAt }
}
