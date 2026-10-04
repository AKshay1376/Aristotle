export interface RetailerAdapter {
  name: string
  matches(host: string): boolean
  productPath: RegExp
  title: string[]
  price: string[]
  originalPrice: string[]
  availability: string[]
  sku?: RegExp
}

const domain = (host: string, value: string) => host === value || host.endsWith(`.${value}`)
const BRAND_SUFFIX = /^(?:com|in|co\.in|co\.uk|co\.jp|com\.au|com\.br|com\.mx|com\.tr|de|fr|it|es|ca|nl|pl|se|sg|ae|sa)$/i
const brandDomain = (host: string, value: string) => {
  const parts = host.split('.')
  const index = parts.lastIndexOf(value)
  return index >= 0 && BRAND_SUFFIX.test(parts.slice(index + 1).join('.'))
}

// Store selectors are optional enhancements; structured data and metadata remain the primary source.
export const retailerAdapters: RetailerAdapter[] = [
  { name: 'Amazon', matches: (h) => brandDomain(h, 'amazon'), productPath: /\/(?:dp|gp\/product)\/([A-Z0-9]{10})/i,
    title: ['#productTitle'], price: ['.a-price .a-offscreen', '#priceblock_ourprice', '#priceblock_dealprice'],
    originalPrice: ['.basisPrice .a-offscreen', '.a-text-price .a-offscreen'], availability: ['#availability span'],
    sku: /\/(?:dp|gp\/product)\/([A-Z0-9]{10})/i },
  { name: 'Flipkart', matches: (h) => domain(h, 'flipkart.com'), productPath: /\/p\/[^/?]+|\/itm[A-Za-z0-9]+/i,
    title: ['.VU-ZEz', 'h1'], price: ['.Nx9bqj', '._30jeq3'], originalPrice: ['.yRaY8j', '._3I9_wc'],
    availability: ['._16FRp0', '[class*="stock" i]'], sku: /\/p\/([A-Za-z0-9]+)/i },
  { name: 'Myntra', matches: (h) => domain(h, 'myntra.com'), productPath: /\/\d{5,}(?:\/|$)/,
    title: ['.pdp-name', '.pdp-title'], price: ['.pdp-price strong'], originalPrice: ['.pdp-mrp s'],
    availability: ['.size-buttons-size-error'], sku: /\/(\d{5,})(?:\/|$)/ },
  { name: 'AJIO', matches: (h) => domain(h, 'ajio.com'), productPath: /\/p\/([A-Za-z0-9]+)/i,
    title: ['.prod-name', 'h1'], price: ['.prod-sp'], originalPrice: ['.prod-cp'], availability: ['.out-of-stock'],
    sku: /\/p\/([A-Za-z0-9]+)/i },
  { name: 'Nike', matches: (h) => domain(h, 'nike.com'), productPath: /\/t\/[^/]+\/[^/]+/i,
    title: ['h1', '[data-testid="product-title"]'], price: ['[data-testid="current-price"]', '[data-test="product-price"]'],
    originalPrice: ['[data-testid="full-price"]'], availability: ['[data-testid="sold-out"]'] },
  { name: 'Adidas', matches: (h) => brandDomain(h, 'adidas'), productPath: /\/[A-Za-z0-9_-]+\.html(?:$|\?)/i,
    title: ['h1'], price: ['[data-testid="product-price"]'], originalPrice: ['[data-testid="original-price"]'],
    availability: ['[data-testid="sold-out"]'] },
  { name: 'Puma', matches: (h) => brandDomain(h, 'puma'), productPath: /\/pd\/[^/?]+/i,
    title: ['h1'], price: ['[data-test-id="price"]'], originalPrice: ['[data-test-id="original-price"]'],
    availability: ['[data-test-id="out-of-stock"]'] },
]

export function retailerFor(host: string): RetailerAdapter | undefined {
  return retailerAdapters.find((adapter) => adapter.matches(host.toLowerCase()))
}
