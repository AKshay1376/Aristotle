import { compact } from '../comparison/normalize'
import type { ProductCandidate } from '../comparison/types'
import type { ProductDocument } from '../types'
import type { ProductAttributeProfile } from './types'

const featurePatterns: Record<string, RegExp> = {
  anc: /\b(?:anc|active noise cancel(?:ling|ation))\b/i,
  wireless: /\b(?:wireless|bluetooth)\b/i,
  'over-ear': /\b(?:over[ -]?ear|circumaural)\b/i,
  earbuds: /\b(?:earbuds?|in[ -]?ear|tws)\b/i,
  waterproof: /\b(?:waterproof|water[ -]?resistan(?:t|ce)|ipx[4-9])\b/i,
  running: /\b(?:running|jogging|training|trainer)\b/i,
  cushioning: /\b(?:cushion(?:ed|ing)?|foam|air max|boost)\b/i,
  leather: /\bleather\b/i,
  microphone: /\b(?:microphone|built[ -]?in mic)\b/i,
  'fast charging': /\b(?:fast|quick|rapid) charg(?:e|ing)\b/i,
  'noise cancellation': /\bnoise cancel(?:ling|ation)\b/i,
}

export function categoryOf(value: string): string | undefined {
  const text = compact(value)
  if (/\b(?:sandals?|slippers?|flip flops?)\b/.test(text)) return 'sandals'
  if (/\b(?:running shoes?|running sneakers?|running trainers?)\b/.test(text)) return 'running_shoes'
  if (/\b(?:casual shoes?|casual sneakers?|lifestyle sneakers?)\b/.test(text)) return 'casual_shoes'
  if (/\b(?:shoes?|sneakers?|trainers?|footwear)\b/.test(text)) return 'shoes'
  if (/\b(?:earbuds?|earphones?|in ear|tws)\b/.test(text)) return 'earbuds'
  if (/\b(?:over ear|on ear|headphones?|headsets?)\b/.test(text)) return /\b(?:over ear|on ear)\b/.test(text) ? 'over_ear_headphones' : 'headphones'
  if (/\b(?:laptops?|notebooks?|macbooks?|chromebooks?)\b/.test(text)) return 'laptops'
  if (/\b(?:tablets?|ipads?)\b/.test(text)) return 'tablets'
  if (/\b(?:smartphones?|mobile phones?|phones?|iphones?)\b/.test(text)) return 'phones'
  return undefined
}

export function compatibleCategory(source: string, found?: string): boolean {
  if (!found) return false
  if (source === found) return true
  if (source === 'shoes') return found === 'running_shoes' || found === 'casual_shoes'
  if (source === 'headphones') return found === 'over_ear_headphones'
  return source === 'over_ear_headphones' && found === 'headphones'
}

export function storageGb(value: string): number | undefined {
  const match = value.match(/\b(\d+(?:\.\d+)?)\s*(TB|GB)\b/i)
  return match ? Number(match[1]) * (match[2].toUpperCase() === 'TB' ? 1024 : 1) : undefined
}
export function batteryHours(value: string): number | undefined {
  const match = value.match(/\b(\d+(?:\.\d+)?)\s*(?:h|hrs?|hours?)\b/i)
  return match ? Number(match[1]) : undefined
}

export function profileOf(item: ProductDocument | ProductCandidate): ProductAttributeProfile {
  const specs = item.specifications ?? []
  const selected = 'selectedVariants' in item ? item.selectedVariants ?? {} : item.variants
  const attributes: Record<string, string> = {}
  for (const entry of specs.slice(0, 50)) attributes[compact(entry.name)] = entry.value.trim()
  for (const [name, value] of Object.entries(selected)) if (typeof value === 'string') attributes[compact(name)] = value.trim()
  attributes['listing title'] = item.title
  if (item.description) attributes['listing description'] = item.description
  if (item.features?.length) attributes['listing features'] = item.features.join(' ')
  const evidence = [item.title, item.category, item.description, ...(item.features ?? []),
    ...specs.map(({ name, value }) => `${name}: ${value}`), ...Object.values(attributes)].filter(Boolean).join(' ')
  const features = Object.entries(featurePatterns).filter(([, pattern]) => pattern.test(evidence)).map(([name]) => name)
  const storage = storageGb(attributes.storage ?? attributes.capacity ?? item.title)
  const battery = batteryHours(attributes['battery life'] ?? attributes.battery ??
    evidence.match(/(?:battery(?: life)?|playtime|playback)[^.;]{0,40}/i)?.[0] ?? '')
  const headlineCategory = categoryOf(`${item.category ?? ''} ${item.title}`)
  const accessory = /\b(?:case|cover|charger|cable|earpads?|replacement|adapter)\b/i.test(item.title)
  return { category: headlineCategory ?? (!accessory && item.description ? categoryOf(item.description) : undefined),
    attributes, features,
    numeric: { ...(storage !== undefined ? { storageGb: storage } : {}),
      ...(battery !== undefined ? { batteryHours: battery } : {}) } }
}

export function hasFeature(profile: ProductAttributeProfile, feature: string): boolean {
  const clean = compact(feature)
  if (clean === 'storage' || /\b(?:gb|tb)\b/.test(clean)) return profile.numeric.storageGb !== undefined
  if (clean === 'battery' || clean === 'battery life') return profile.numeric.batteryHours !== undefined
  const aliases = Object.entries(featurePatterns).find(([name]) => compact(name) === clean)
  return aliases ? profile.features.includes(aliases[0]) :
    Object.entries(profile.attributes).some(([key, value]) => compact(`${key} ${value}`).includes(clean)) ||
      profile.features.some((name) => compact(name).includes(clean))
}
