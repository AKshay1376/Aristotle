const TRACKING = /^(utm_[a-z0-9_]+|fbclid|gclid|gbraid|wbraid|msclkid|mc_cid|mc_eid|ref|ref_|tag|ascsubtag|affid|affiliate|campaign|source|spm|pf_rd_.*|qid|sr|sessionid|session_id|sid|access_token|auth_token)$/i
const VARIANT = /^(variant|variation|color|colour|size|storage|capacity|model|configuration|style|sku|asin|pid|iid|th)$/i

export function normalizeProductUrl(value: string): string {
  const url = new URL(value)
  url.hash = ''
  for (const key of [...url.searchParams.keys()]) if (TRACKING.test(key)) url.searchParams.delete(key)
  url.searchParams.sort()
  return url.href
}

export function productSourceId(retailer: string, url: string, sku?: string): string {
  const cleanSku = sku?.trim().toLowerCase()
  if (cleanSku && cleanSku.length <= 100) {
    const parsed = new URL(url)
    const variant = new URLSearchParams([...parsed.searchParams].filter(([key]) => VARIANT.test(key)))
    variant.sort()
    return `product:${retailer.toLowerCase()}:${cleanSku}${variant.size ? `?${variant}` : ''}`
  }
  return `product:${normalizeProductUrl(url)}`
}

export function productContentIdentity(document: { sourceId: string; title: string; brand?: string;
  price?: { amount: number; currency?: string }; originalPrice?: { amount: number; currency?: string };
  availability?: string; description?: string; features: string[]; specifications: { name: string; value: string }[];
  variants: { name: string; values: string[] }[]; selectedVariants?: Record<string, string>;
  rating?: number; reviewCount?: number }): string {
  const raw = JSON.stringify([document.sourceId, document.title, document.brand, document.price,
    document.originalPrice, document.availability, document.description, document.features,
    document.specifications, document.variants, document.selectedVariants, document.rating, document.reviewCount])
  let hash = 2166136261
  for (let i = 0; i < raw.length; i++) hash = Math.imul(hash ^ raw.charCodeAt(i), 16777619)
  return `${document.sourceId}:${(hash >>> 0).toString(16)}`
}
