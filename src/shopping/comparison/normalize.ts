import { normalizeProductUrl } from '../identity'
import type { ProductPrice } from '../types'

export const tidy = (value: string): string => value.normalize('NFKC').replace(/\s+/g, ' ').trim()
export const words = (value: string): string[] => tidy(value.toLowerCase())
  .replace(/\b(\d+)\s+(gb|tb|mb)\b/g, '$1$2').match(/[\p{L}\p{N}]+/gu) ?? []
export const compact = (value: string): string => words(value).join(' ')

export function normalizePrice(value: unknown, currencyHint?: string): ProductPrice | undefined {
  if (typeof value === 'number') {
    return Number.isFinite(value) && value >= 0 ? { amount: value, display: String(value),
      ...(currencyHint ? { currency: currencyHint.toUpperCase() } : {}) } : undefined
  }
  if (typeof value !== 'string') return undefined
  const display = tidy(value).slice(0, 100)
  const match = display.match(/\d+(?:[.,]\d+)*(?:\s\d{3}(?:[.,]\d+)*)*/)
  if (!match) return undefined
  let numeric = match[0].replace(/\s/g, '')
  const last = Math.max(numeric.lastIndexOf(','), numeric.lastIndexOf('.'))
  if (last >= 0 && numeric.length - last - 1 <= 2) {
    numeric = numeric.slice(0, last).replace(/[.,]/g, '') + '.' + numeric.slice(last + 1)
  } else numeric = numeric.replace(/[.,]/g, '')
  const amount = Number(numeric)
  if (!Number.isFinite(amount) || amount < 0) return undefined
  const currency = /\b(?:INR|Rs\.?|Rupees?)\b|₹/i.test(display) ? 'INR' :
    /\b(?:USD|US\$)\b|\$/i.test(display) ? 'USD' :
      /\bEUR\b|€/i.test(display) ? 'EUR' : /\bGBP\b|£/i.test(display) ? 'GBP' :
        currencyHint?.toUpperCase()
  return { amount, display, ...(currency ? { currency } : {}) }
}

export function safeListingUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string' || raw.length > 2_048) return undefined
  try {
    const url = new URL(raw)
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return undefined
    if (/(^|\.)google\.(?:[a-z]{2,}|co\.[a-z]{2})$/.test(url.hostname) ||
      /(^|\.)(?:googleadservices|googleusercontent|serpapi)\.com$/.test(url.hostname) ||
      /^(?:\d{1,3}\.){3}\d{1,3}$/.test(url.hostname) || url.hostname.startsWith('[') ||
      /(?:^|\.)(?:localhost|local|internal|lan)$/.test(url.hostname)) return undefined
    return normalizeProductUrl(url.href)
  } catch { return undefined }
}
