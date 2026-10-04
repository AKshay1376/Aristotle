import assert from 'node:assert/strict'
import { test } from 'node:test'
import { build } from 'esbuild'

const bundle = await build({ stdin: { contents: `
  export { normalizePrice, safeListingUrl } from './src/shopping/comparison/normalize.ts'
  export { productSearchQuery } from './src/shopping/comparison/query.ts'
  export { matchProduct, compareProducts } from './src/shopping/comparison/matching.ts'
  export { comparisonCacheKey, isFreshComparison, COMPARISON_TTL_MS } from './src/shopping/comparison/cache.ts'
  export { validateProductComparison } from './src/shopping/comparison/validation.ts'
  export { comparisonSummary } from './src/shopping/comparison/summary.ts'
  export { SerpApiShoppingProvider } from './server/shopping/providers/serpapi.ts'
  export { retrieveContext } from './server/retrieval.ts'
  export { validateAskRequest } from './src/ask/validation.ts'
  export { analysisDraft } from './src/saved/create.ts'
  export { validateApplyRequest } from './src/apply/validation.ts'
  export { applyToProject } from './server/apply.ts'
`, resolveDir: process.cwd(), sourcefile: 'comparison-test-entry.ts' }, bundle: true, write: false,
format: 'esm', platform: 'node' })
const comparison = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`)

const current = { sourceId: 'product:shop.example:sku-a', url: 'https://shop.example/p/iphone17?utm_source=x',
  normalizedUrl: 'https://shop.example/p/iphone17', retailer: 'Shop',
  title: 'Apple iPhone 17 256GB Black', brand: 'Apple', model: 'iPhone 17', sku: 'SKU-A',
  price: { amount: 12999, currency: 'INR', display: '₹12,999' },
  selectedVariants: { storage: '256GB', color: 'Black' },
  features: [], specifications: [], variants: [], images: [], extractedAt: Date.now() }
const candidate = (overrides = {}) => ({ id: 'listing-a', retailer: 'Other Store',
  title: 'Apple iPhone 17 256GB Black', url: 'https://other.example/iphone17?utm_source=ads',
  brand: 'Apple', model: 'iPhone 17', variants: { storage: '256GB', color: 'Black' },
  price: { amount: 9999, currency: 'INR', display: '₹9,999' }, extractedAt: Date.now(),
  sourceProvider: 'test', ...overrides })
const match = (product, listing) => comparison.matchProduct(comparison.productSearchQuery(product), product, listing)

test('exact matching, brand/model and serious variant rejection', () => {
  assert.equal(match(current, candidate()).matchConfidence, 'exact')
  assert.deepEqual(match(current, candidate({ brand: 'Samsung' })).reasons, ['brand differs'])
  assert.deepEqual(match(current, candidate({ model: 'iPhone 16' })).reasons, ['model differs'])
  assert.deepEqual(match(current, candidate({ title: 'Apple iPhone 17 128GB Black', variants: { storage: '128GB', color: 'Black' } })).reasons, ['storage differs'])
  assert.deepEqual(match(current, candidate({ title: 'Apple iPhone 17 256GB Blue', variants: { storage: '256GB', color: 'Blue' } })).reasons, ['color differs'])
  assert.equal(match(current, candidate({ title: 'Apple iPhone 17 256GB', variants: { storage: '256GB' } })).matchConfidence, 'possible')
  assert.equal(match(current, candidate({ title: 'apple iPhone-17, 256 GB black' })).matchConfidence, 'exact')
  const opaque = { ...current, url: 'https://shop.example/p/iphone17?variant=abc', selectedVariants: undefined }
  assert.equal(match(opaque, candidate()).matchConfidence, 'possible')
})

test('size, audience and pack size mismatch cannot become a price comparison', () => {
  const shoe = { ...current, title: 'Nike Air Max 90 Men UK 9 Black', brand: 'Nike', model: 'Air Max 90',
    selectedVariants: { size: 'UK 9', color: 'Black' } }
  const shoeListing = candidate({ title: shoe.title, brand: 'Nike', model: 'Air Max 90',
    variants: { size: 'UK 9', color: 'Black' } })
  assert.equal(match(shoe, shoeListing).matchConfidence, 'exact')
  assert.deepEqual(match(shoe, { ...shoeListing, variants: { size: 'US 9', color: 'Black' } }).reasons, ['size differs'])
  assert.deepEqual(match(shoe, { ...shoeListing, title: 'Nike Air Max 90 Kids UK 9 Black' }).reasons, ['audience differs'])
  const pack = { ...current, title: 'Cocoa Bar 2 Pack', brand: 'Cocoa', model: undefined,
    selectedVariants: { 'pack size': '2 Pack' } }
  assert.deepEqual(match(pack, candidate({ title: 'Cocoa Bar 4 Pack', brand: 'Cocoa', model: undefined,
    variants: { 'pack size': '4 Pack' } })).reasons, ['pack size differs'])
})

test('price parsing, sale versus original, URL tracking and deduplication', () => {
  assert.deepEqual(comparison.normalizePrice('₹12,999'), { amount: 12999, display: '₹12,999', currency: 'INR' })
  assert.deepEqual(comparison.normalizePrice('Rs. 12,999'), { amount: 12999, display: 'Rs. 12,999', currency: 'INR' })
  assert.deepEqual(comparison.normalizePrice('INR 12999'), { amount: 12999, display: 'INR 12999', currency: 'INR' })
  assert.deepEqual(comparison.normalizePrice('$199.99'), { amount: 199.99, display: '$199.99', currency: 'USD' })
  assert.equal(comparison.safeListingUrl('https://other.example/p?utm_source=a&size=9'), 'https://other.example/p?size=9')
  assert.equal(comparison.safeListingUrl('https://www.google.com/shopping/product/123'), undefined)
  const one = candidate({ originalPrice: { amount: 11999, currency: 'INR', display: '₹11,999' } })
  const result = comparison.compareProducts(current, [one, { ...one, id: 'listing-b', url: 'https://other.example/iphone17?utm_source=other' }], 'test')
  assert.equal(result.matches.length, 1)
  assert.equal(result.matches[0].candidate.originalPrice.amount, 11999)
  assert.equal(result.lowestPrice.amount, 9999)
  assert.equal(result.currentPriceDifference.amount, 3000)
})

test('missing or different-currency prices never contribute to lowest found', () => {
  const result = comparison.compareProducts(current, [candidate({ price: undefined }),
    candidate({ id: 'us', url: 'https://us.example/p', price: { amount: 20, currency: 'USD', display: '$20' } })], 'test')
  assert.equal(result.matches.length, 2)
  assert.equal(result.lowestPrice, undefined)
  assert.equal(result.currentPriceDifference, undefined)
  const cheaperCurrent = { ...current, price: { amount: 9000, currency: 'INR', display: '₹9,000' } }
  const withCurrent = comparison.compareProducts(cheaperCurrent, [candidate()], 'test')
  assert.equal(withCurrent.lowestPrice.retailer, 'Shop')
  assert.equal(withCurrent.lowestPrice.amount, 9000)
  assert.equal(withCurrent.currentPriceDifference, undefined)
  const possible = comparison.compareProducts(current, [candidate({ title: 'Apple iPhone 17 256GB', variants: { storage: '256GB' } })], 'test')
  assert.equal(possible.matches[0].matchConfidence, 'possible')
  assert.equal(possible.lowestPrice, undefined)
})

test('TTL cache and query identity invalidate changed product variants', () => {
  const result = comparison.compareProducts(current, [candidate()], 'test', 1000)
  assert.ok(comparison.isFreshComparison(result, current, 1000 + comparison.COMPARISON_TTL_MS - 1))
  assert.equal(comparison.isFreshComparison(result, current, 1000 + comparison.COMPARISON_TTL_MS), false)
  const other = { ...current, selectedVariants: { storage: '128GB', color: 'Black' } }
  assert.notEqual(comparison.comparisonCacheKey(current, 'test'), comparison.comparisonCacheKey(other, 'test'))
  assert.equal(comparison.isFreshComparison(result, other, 1100), false)
  assert.equal(comparison.validateProductComparison(result, other), undefined)
})

test('Ask, Save and Apply carry a compact grounded comparison', async () => {
  const result = comparison.compareProducts(current, [candidate()], 'test')
  const ask = comparison.validateAskRequest({ question: 'Which is lower?', source: { kind: 'product', document: current, comparison: result } })
  assert.ok(ask)
  const excerpts = comparison.retrieveContext(ask).excerpts
  assert.equal(excerpts.length, 2)
  assert.match(excerpts[1], /lowestPriceAmongFound/)
  assert.match(excerpts[1], /9999/)
  const source = { type: 'product', title: current.title, url: current.normalizedUrl, productId: current.sourceId }
  const draft = comparison.analysisDraft(source, 'Comparison: Apple iPhone 17', comparison.comparisonSummary(result))
  assert.match(draft.content, /Other Store/)
  assert.match(draft.content, /Compared/)
  const apply = comparison.validateApplyRequest({ projectId: 'project-1',
    source: { sourceId: current.sourceId, type: 'product', title: current.title, url: current.normalizedUrl },
    sourceContent: current.title, productDocument: current, productComparison: result,
    project: { name: 'Research', goals: ['Compare public prices'] }, relevantSavedInsights: [] })
  assert.ok(apply)
  let prompt = ''
  const provider = { modelName: 'test', async generate(_system, input) { prompt = input; return {
    summary: 'One listing was found.', applications: [], experiments: [], metrics: [], risksOrCaveats: [], nextActions: [],
  } } }
  await comparison.applyToProject(apply, provider, new AbortController().signal)
  assert.match(prompt, /lowestPriceAmongFound/)
  assert.match(prompt, /9999/)
})

test('SerpApi adapter handles direct links, selected seller links, malformed results and provider failures', async () => {
  const calls = []
  const fetcher = async (url) => {
    calls.push(url)
    if (url.searchParams.get('engine') === 'google_shopping') return Response.json({ shopping_results: [
      { product_id: '1234', title: current.title, source: 'Other Store', price: '₹9,999', old_price: '₹11,999',
        direct_link: 'https://other.example/iphone17?utm_source=shopping' },
      { product_id: '4321', title: current.title, source: 'Third Store', price: '₹10,499' },
    ] })
    return Response.json({ product_results: { title: current.title }, sellers_results: { online_sellers: [
      { name: 'Third Store', direct_link: 'https://third.example/iphone17', base_price: '₹10,499' },
    ] } })
  }
  const adapter = new comparison.SerpApiShoppingProvider('placeholder-only', fetcher)
  const found = await adapter.search(comparison.productSearchQuery(current), current, new AbortController().signal)
  assert.equal(found.length >= 2, true)
  assert.equal(found[0].price.amount, 9999)
  assert.equal(found[0].originalPrice.amount, 11999)
  assert.equal(calls[0].searchParams.get('gl'), 'in')
  assert.equal(calls.length, 3)
  const malformed = new comparison.SerpApiShoppingProvider('placeholder-only', async () => Response.json({ shopping_results: {} }))
  await assert.rejects(malformed.search(comparison.productSearchQuery(current), current, new AbortController().signal),
    (error) => error.code === 'malformed_response')
  const denied = new comparison.SerpApiShoppingProvider('placeholder-only', async () => new Response('', { status: 429 }))
  await assert.rejects(denied.search(comparison.productSearchQuery(current), current, new AbortController().signal),
    (error) => error.code === 'rate_limited')
})
