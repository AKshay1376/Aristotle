import { productContentIdentity } from '../identity'
import { validateProductDocument } from '../validation'
import { compact } from '../comparison/normalize'
import type { ProductSearchQuery } from '../comparison/types'
import { categoryOf, compatibleCategory, profileOf } from './profile'
import type { NormalizedRecommendationRequest, RecommendationConstraints, RecommendationIntent, RecommendationRequest } from './types'

const intents: RecommendationIntent[] = ['similar', 'cheaper', 'better_value', 'better_specs', 'custom']
const categoryLabel: Record<string, string> = { running_shoes: 'running shoes', casual_shoes: 'casual sneakers',
  shoes: 'shoes', sandals: 'sandals', over_ear_headphones: 'over-ear headphones', headphones: 'headphones',
  earbuds: 'earbuds', laptops: 'laptops', tablets: 'tablets', phones: 'smartphones' }
const cleanList = (items?: string[]) => [...new Set((items ?? []).map((item) => item.trim().toLowerCase())
  .filter((item) => item.length > 0 && item.length <= 80))].slice(0, 12).sort()
const positive = (value: unknown): number | undefined => typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : undefined
const hash = (value: string): string => {
  let result = 2166136261
  for (let index = 0; index < value.length; index++) result = Math.imul(result ^ value.charCodeAt(index), 16777619)
  return (result >>> 0).toString(16)
}
const moneyNumber = (value: string) => Number(value.replace(/,/g, ''))

export class RecommendationRequestError extends Error {}

const object = (value: unknown): Record<string, unknown> | undefined =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined
export function parseRecommendationRequest(value: unknown): RecommendationRequest | undefined {
  const data = object(value), document = validateProductDocument(data?.currentProduct)
  const raw = data?.constraints === undefined ? {} : object(data.constraints)
  if (!data || !document || !raw || !intents.includes(data.intent as RecommendationIntent) ||
    data.customPrompt !== undefined && (typeof data.customPrompt !== 'string' || data.customPrompt.length > 300)) return undefined
  const numeric = ['maxPrice', 'minPrice', 'minStorageGb', 'minBatteryHours', 'maxResults'] as const
  if (numeric.some((key) => raw[key] !== undefined && (typeof raw[key] !== 'number' || !Number.isFinite(raw[key])))) return undefined
  for (const key of ['brandInclude', 'brandExclude', 'requiredFeatures', 'preferredFeatures'] as const) {
    if (raw[key] !== undefined && (!Array.isArray(raw[key]) || raw[key].length > 12 ||
      raw[key].some((entry: unknown) => typeof entry !== 'string' || entry.length > 80))) return undefined
  }
  if (['currency', 'category'].some((key) => raw[key] !== undefined &&
    (typeof raw[key] !== 'string' || raw[key].length > 100))) return undefined
  const variants = raw.variantRequirements === undefined ? {} : object(raw.variantRequirements)
  if (!variants || Object.keys(variants).length > 12 || Object.entries(variants).some(([key, entry]) =>
    key.length > 80 || typeof entry !== 'string' || entry.length > 80)) return undefined
  return { currentProduct: document, intent: data.intent as RecommendationIntent,
    constraints: raw as RecommendationConstraints,
    ...(typeof data.customPrompt === 'string' ? { customPrompt: data.customPrompt } : {}) }
}

/** Parse only bounded, recognizable instructions; never silently treat unknown custom text as a hard constraint. */
export function normalizeRecommendationRequest(input: RecommendationRequest): NormalizedRecommendationRequest {
  if (!intents.includes(input.intent) || input.customPrompt && input.customPrompt.length > 300)
    throw new RecommendationRequestError('Recommendation request is invalid.')
  const source = profileOf(input.currentProduct)
  const prompt = input.customPrompt?.trim() ?? ''
  const original = input.constraints ?? {}
  const explicitCategory = categoryOf(original.category ?? '') ?? categoryOf(prompt)
  const sourceCategory = source.category ?? explicitCategory
  if (!sourceCategory) throw new RecommendationRequestError('This product category is not supported for alternatives yet. Name a category in your request.')
  if (input.intent === 'custom' && !prompt && !Object.keys(original).some((key) => key !== 'maxResults'))
    throw new RecommendationRequestError('Add a request or a filter for custom alternatives.')
  const parsed: RecommendationConstraints = { ...original }
  let understood = 0
  let intent = input.intent
  if (/\bcheaper|lower priced|less expensive\b/i.test(prompt)) { if (intent === 'similar' || intent === 'custom') intent = 'cheaper'; understood++ }
  if (/\bbetter value|same specs.*better value\b/i.test(prompt)) { if (intent === 'similar' || intent === 'custom') intent = 'better_value'; understood++ }
  if (/\bbetter (?:battery|specs?|features?)\b/i.test(prompt)) { if (intent === 'similar' || intent === 'custom') intent = 'better_specs'; understood++ }
  if (/\bsimilar|same style|same specs|same features\b/i.test(prompt)) understood++
  const maximum = prompt.match(/\b(?:under|below|less than|up to|budget(?: of)?)\s*(?:₹|\$|inr\s*|usd\s*)?([\d,]+(?:\.\d+)?)/i)
  if (maximum) { parsed.maxPrice = moneyNumber(maximum[1]); understood++ }
  const minimum = prompt.match(/\b(?:over|above|more than)\s*(?:₹|\$|inr\s*|usd\s*)?([\d,]+(?:\.\d+)?)/i)
  if (minimum) { parsed.minPrice = moneyNumber(minimum[1]); understood++ }
  if (/₹|\bINR\b/i.test(prompt)) parsed.currency = 'INR'
  if (/\$|\bUSD\b/i.test(prompt)) parsed.currency = 'USD'
  const storage = prompt.match(/\b(?:at least|minimum|min\.?|>=)\s*(\d+(?:\.\d+)?)\s*(GB|TB)\b/i)
  if (storage) { parsed.minStorageGb = Number(storage[1]) * (storage[2].toUpperCase() === 'TB' ? 1024 : 1); understood++ }
  const battery = prompt.match(/\b(?:at least|minimum|min\.?|>=)\s*(\d+(?:\.\d+)?)\s*(?:h|hrs?|hours?)\b/i) ??
    prompt.match(/\bbattery[^.;]{0,25}?\b(?:at least|minimum)\s*(\d+(?:\.\d+)?)\s*(?:h|hrs?|hours?)\b/i)
  if (battery) { parsed.minBatteryHours = Number(battery[1]); understood++ }
  if (/\bbetter battery\b/i.test(prompt) && !battery) {
    if (source.numeric.batteryHours === undefined) throw new RecommendationRequestError(
      'The current product has no listed battery-life figure. Enter a minimum number of hours instead.')
    parsed.minBatteryHours = source.numeric.batteryHours + 0.01
    parsed.preferredFeatures = [...(parsed.preferredFeatures ?? []), 'battery life']; understood++
  }
  const must = prompt.match(/\b(?:must have|needs?|require(?:s|d)?)\s+([^.;]+)/i)?.[1]
  if (must) {
    const terms = must.replace(/\b(?:at least|minimum|min\.?)\s*\d+(?:\.\d+)?\s*(?:GB|TB|h|hrs?|hours?)\s*(?:storage|battery)?/gi, '')
      .split(/\s+and\s+|,/i).map((item) => item.trim()).filter((item) => item && item.length < 60)
    if (terms.length) { parsed.requiredFeatures = [...(parsed.requiredFeatures ?? []), ...terms]; understood++ }
  }
  const exclude = prompt.match(/\b(?:exclude|without|no)\s+([\p{L}\p{N}-]+)\s+(?:brand|products?)\b/iu)
  if (exclude) { parsed.brandExclude = [...(parsed.brandExclude ?? []), exclude[1]]; understood++ }
  const requestedCategory = categoryOf(prompt)
  if (requestedCategory && !compatibleCategory(sourceCategory, requestedCategory) &&
    !compatibleCategory(requestedCategory, sourceCategory)) {
    parsed.category = requestedCategory; understood++
  }
  if (prompt && understood === 0) throw new RecommendationRequestError(
    'Could not interpret that request. Use a budget, “at least 256GB”, “at least 30h battery”, or “must have ANC”.')
  const leftover = prompt
    .replace(/\b(?:under|below|less than|up to|budget(?: of)?|over|above|more than)\s*(?:₹|\$|inr\s*|usd\s*)?[\d,]+(?:\.\d+)?/gi, ' ')
    .replace(/\b(?:at least|minimum|min\.?|>=)\s*\d+(?:\.\d+)?\s*(?:GB|TB|h|hrs?|hours?)\s*(?:storage|battery)?/gi, ' ')
    .replace(/\b(?:must have|needs?|require(?:s|d)?)\s+[^.;]+/gi, ' ')
    .replace(/\b(?:exclude|without|no)\s+[\p{L}\p{N}-]+\s+(?:brand|products?)\b/giu, ' ')
    .replace(/\b(?:better battery life|better battery|better specs?|better features?|better value|same style|same specs?|similar features?|similar|cheaper|lower priced|less expensive)\b/gi, ' ')
    .replace(/\b(?:running|casual|shoes?|sneakers?|trainers?|sandals?|headphones?|headsets?|earbuds?|earphones?|laptops?|notebooks?|tablets?|smartphones?|phones?|iphones?)\b/gi, ' ')
    .replace(/\b(?:find|show|me|something|alternatives?|options?|products?|with|the|a|an|but|and|for|that|has|have|current|this|same)\b/gi, ' ')
    .replace(/[₹$.,!?]/g, ' ').trim()
  if (/[\p{L}\p{N}]/u.test(leftover)) throw new RecommendationRequestError(
    'Part of that request was unclear. Use the explicit feature filters or a supported budget, storage, or battery phrase.')
  const category = parsed.category ? categoryOf(parsed.category) ?? parsed.category : sourceCategory
  if (!categoryLabel[category]) throw new RecommendationRequestError('The requested product category is not supported yet.')
  const currency = (parsed.currency ?? input.currentProduct.price?.currency)?.toUpperCase()
  if (currency && !/^[A-Z]{3}$/.test(currency)) throw new RecommendationRequestError('Choose a valid currency.')
  if ((parsed.maxPrice !== undefined || parsed.minPrice !== undefined || intent === 'cheaper') && !currency)
    throw new RecommendationRequestError('A known currency is needed to compare prices.')
  if (intent === 'cheaper' && !input.currentProduct.price?.currency)
    throw new RecommendationRequestError('The current product needs a listed price to find cheaper alternatives.')
  if (parsed.maxResults !== undefined && (!Number.isInteger(parsed.maxResults) || parsed.maxResults < 1))
    throw new RecommendationRequestError('Result count must be a positive whole number.')
  const constraints: RecommendationConstraints = { category,
    ...(currency ? { currency } : {}),
    ...(positive(parsed.maxPrice) ? { maxPrice: parsed.maxPrice } : {}),
    ...(positive(parsed.minPrice) ? { minPrice: parsed.minPrice } : {}),
    ...(positive(parsed.minStorageGb) ? { minStorageGb: parsed.minStorageGb } : {}),
    ...(positive(parsed.minBatteryHours) ? { minBatteryHours: parsed.minBatteryHours } : {}),
    brandInclude: cleanList(parsed.brandInclude), brandExclude: cleanList(parsed.brandExclude),
    requiredFeatures: cleanList(parsed.requiredFeatures), preferredFeatures: cleanList(parsed.preferredFeatures),
    variantRequirements: Object.fromEntries(Object.entries(parsed.variantRequirements ?? {}).slice(0, 12)
      .map(([key, value]) => [compact(key), String(value).trim().slice(0, 80)]).sort(([a], [b]) => a.localeCompare(b))),
    maxResults: Math.min(10, Math.max(1, Math.floor(parsed.maxResults ?? 5))) }
  if ((parsed.maxPrice !== undefined && !positive(parsed.maxPrice)) ||
    (parsed.minPrice !== undefined && !positive(parsed.minPrice)) ||
    (parsed.minStorageGb !== undefined && !positive(parsed.minStorageGb)) ||
    (parsed.minBatteryHours !== undefined && !positive(parsed.minBatteryHours)) ||
    (constraints.minPrice && constraints.maxPrice && constraints.minPrice > constraints.maxPrice))
    throw new RecommendationRequestError('Price or specification constraints are invalid.')
  const featureTerms = [...source.features.slice(0, 3), ...(constraints.requiredFeatures ?? [])]
  const queryParts = [categoryLabel[category], ...new Set(featureTerms),
    ...Object.values(constraints.variantRequirements ?? {}),
    ...(constraints.brandInclude?.length === 1 ? constraints.brandInclude : []),
    ...(constraints.maxPrice ? [`under ${constraints.currency ?? ''} ${constraints.maxPrice}`] : [])]
  const queryText = queryParts.join(' ').replace(/\s+/g, ' ').trim().slice(0, 200)
  const queryIdentity = hash(JSON.stringify([productContentIdentity(input.currentProduct), intent, constraints, queryText]))
  return { currentProduct: input.currentProduct, intent, constraints, queryText, queryIdentity }
}

export function recommendationSearchQuery(request: NormalizedRecommendationRequest): ProductSearchQuery {
  const { currentProduct, constraints } = request
  return { title: currentProduct.title, category: constraints.category, variants: constraints.variantRequirements ?? {},
    ...(constraints.currency ? { currency: constraints.currency } : {}), text: request.queryText,
    identity: request.queryIdentity }
}
