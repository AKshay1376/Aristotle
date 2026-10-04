import assert from 'node:assert/strict'
import { test } from 'node:test'
import { build } from 'esbuild'

const bundle = await build({ stdin: { contents: `
  export { normalizeRecommendationRequest, parseRecommendationRequest, recommendationSearchQuery } from './src/shopping/recommendations/request.ts'
  export { profileOf } from './src/shopping/recommendations/profile.ts'
  export { rankRecommendations } from './src/shopping/recommendations/ranking.ts'
  export { validateRecommendationResult } from './src/shopping/recommendations/validation.ts'
  export { recommendationCacheKey, freshRecommendation, RECOMMENDATION_TTL_MS } from './src/shopping/recommendations/cache.ts'
  export { recommendationComparison, recommendationSummary, candidateProductDocument, recommendationComparisonSummary } from './src/shopping/recommendations/integrations.ts'
  export { answerRecommendations } from './src/shopping/recommendations/answers.ts'
  export { recommendProducts } from './server/shopping/recommend.ts'
  export { SerpApiShoppingProvider } from './server/shopping/providers/serpapi.ts'
  export { createTrackingRecord } from './server/shopping/tracking/tracker.ts'
  export { validateProductDocument } from './src/shopping/validation.ts'
  export { analysisDraft } from './src/saved/create.ts'
  export { validateApplyRequest } from './src/apply/validation.ts'
  export { createApplyRequest } from './src/apply/create.ts'
`, resolveDir: process.cwd(), sourcefile: 'recommendation-test-entry.ts' }, bundle: true, write: false,
format: 'esm', platform: 'node' })
const rec = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`)

const now = Date.now()
const headphones = { sourceId: 'product:shop.example:wh-1000xm6', url: 'https://shop.example/sony-xm6',
  normalizedUrl: 'https://shop.example/sony-xm6', retailer: 'Shop',
  title: 'Sony WH-1000XM6 over-ear wireless ANC headphones', brand: 'Sony', model: 'WH-1000XM6', sku: 'WH-1000XM6',
  category: 'Headphones', price: { amount: 30000, currency: 'INR', display: '₹30,000' },
  features: ['Active noise cancelling', 'Wireless'], specifications: [{ name: 'Battery life', value: '30 hours' }],
  variants: [], selectedVariants: {}, images: [], extractedAt: now }
const listing = (title, amount, overrides = {}) => ({ id: title, retailer: 'Other Store', title,
  url: `https://other.example/${encodeURIComponent(title)}`, price: { amount, currency: 'INR', display: `₹${amount}` },
  variants: {}, extractedAt: now, sourceProvider: 'test', ...overrides })
const sony = listing('Sony ULT Wear over-ear wireless ANC headphones', 17000,
  { brand: 'Sony', specifications: [{ name: 'Battery life', value: '30 hours' }] })
const sennheiser = listing('Sennheiser Accentum Plus over-ear wireless ANC headphones', 19000,
  { brand: 'Sennheiser', specifications: [{ name: 'Battery life', value: '50 hours' }], rating: 4.5, reviewCount: 300 })
const earbuds = listing('Sony wireless ANC earbuds', 9000, { brand: 'Sony' })
const input = (intent = 'similar', constraints = {}, customPrompt) =>
  ({ currentProduct: headphones, intent, constraints, ...(customPrompt ? { customPrompt } : {}) })
const run = (request, candidates = [sony, sennheiser, earbuds]) => {
  const normalized = rec.normalizeRecommendationRequest(request)
  return rec.rankRecommendations(normalized, candidates, 'test', now)
}

test('deterministic natural language constraints build a category query, not the raw title', () => {
  const request = rec.normalizeRecommendationRequest(input('similar', {}, 'Find headphones with similar features but better battery life'))
  assert.equal(request.intent, 'better_specs')
  assert.ok(!request.queryText.includes('WH-1000XM6'))
  assert.match(request.queryText, /headphones/)
  assert.deepEqual(request.constraints.preferredFeatures, ['battery life'])
  assert.ok(request.constraints.minBatteryHours > 30)
  assert.deepEqual(rec.rankRecommendations(request, [sony, sennheiser], 'test').recommendations
    .map((item) => item.candidate.title), [sennheiser.title])
  assert.equal(rec.normalizeRecommendationRequest(input('similar', {}, 'Show cheaper alternatives with same style')).intent, 'cheaper')
  assert.equal(rec.normalizeRecommendationRequest(input('similar', {}, 'Find something with same specs but better value')).intent, 'better_value')
  assert.equal(rec.normalizeRecommendationRequest(input('similar', {}, 'Show alternatives under ₹8,000')).constraints.maxPrice, 8000)
  assert.throws(() => rec.normalizeRecommendationRequest(input('custom', {}, 'find a lighter option')), /unclear|interpret/i)
})

test('cheaper, maximum price, brand exclusion, and required features are hard filters', () => {
  const expensive = listing('Bose QuietComfort over-ear wireless ANC headphones', 35000, { brand: 'Bose' })
  assert.deepEqual(run(input('cheaper'), [expensive, sony]).recommendations.map((item) => item.candidate.title), [sony.title])
  assert.deepEqual(run(input('similar', { maxPrice: 18000 }), [sony, sennheiser]).recommendations.map((item) => item.candidate.title), [sony.title])
  assert.deepEqual(run(input('similar', { brandExclude: ['Sony'] }), [sony, sennheiser]).recommendations.map((item) => item.candidate.title), [sennheiser.title])
  assert.deepEqual(run(input('similar', { requiredFeatures: ['ANC'] }), [sony, listing('Plain over-ear wired headphones', 9000)])
    .recommendations.map((item) => item.candidate.title), [sony.title])
})

test('category compatibility rejects earbuds, sandals and tablets for other product classes', () => {
  assert.equal(run(input(), [earbuds]).recommendations.length, 0)
  const shoe = { ...headphones, title: 'Nike Pegasus running shoes', brand: 'Nike', model: 'Pegasus',
    category: 'Running shoes', features: ['Cushioned running'], specifications: [] }
  const shoeRequest = rec.normalizeRecommendationRequest({ currentProduct: shoe, intent: 'similar' })
  assert.equal(rec.rankRecommendations(shoeRequest, [listing('Casual leather sandals', 3000)], 'test').recommendations.length, 0)
  const laptop = { ...headphones, title: 'Dell Inspiron laptop', brand: 'Dell', model: 'Inspiron', category: 'Laptop' }
  const laptopRequest = rec.normalizeRecommendationRequest({ currentProduct: laptop, intent: 'similar' })
  assert.equal(rec.rankRecommendations(laptopRequest, [listing('Samsung Galaxy tablet', 12000)], 'test').recommendations.length, 0)
  assert.equal(rec.rankRecommendations(laptopRequest, [listing('Sleeve for Dell Inspiron laptop', 1200)], 'test').recommendations.length, 0)
  const tabletRequest = rec.normalizeRecommendationRequest({ currentProduct: laptop, intent: 'custom',
    customPrompt: 'find tablets' })
  assert.equal(rec.rankRecommendations(tabletRequest, [listing('Samsung Galaxy tablet', 12000)], 'test').recommendations.length, 1)
})

test('storage, battery, variant and unknown specifications are not guessed', () => {
  const phone = { ...headphones, title: 'Apple iPhone 17 128GB smartphone', brand: 'Apple', model: 'iPhone 17',
    category: 'Smartphone', selectedVariants: { storage: '128GB' }, specifications: [] }
  const large = listing('Samsung Galaxy S26 256GB smartphone', 25000, { brand: 'Samsung', variants: { storage: '256GB' } })
  const small = listing('Samsung Galaxy S26 128GB smartphone', 20000, { brand: 'Samsung', variants: { storage: '128GB' } })
  const request = rec.normalizeRecommendationRequest({ currentProduct: phone, intent: 'similar',
    customPrompt: 'at least 256GB storage' })
  assert.deepEqual(rec.rankRecommendations(request, [small, large], 'test').recommendations.map((item) => item.candidate.title), [large.title])
  assert.deepEqual(run(input('similar', { minBatteryHours: 40 }), [sony, sennheiser]).recommendations.map((item) => item.candidate.title), [sennheiser.title])
  assert.equal(run(input('similar', { variantRequirements: { color: 'Black' } }), [sony]).recommendations.length, 0)
  assert.equal(rec.profileOf(listing('Generic over-ear headphones', 10000)).numeric.batteryHours, undefined)
})

test('similarity and value ranking use listed facts and provide supported reasons and tradeoffs', () => {
  const similar = run(input('similar'), [sony, sennheiser])
  assert.equal(similar.recommendations.length, 2)
  assert.ok(similar.recommendations[0].matchedFeatures.includes('anc'))
  assert.match(similar.recommendations[0].reasons.join(' '), /category|listed/i)
  const weak = listing('Generic over-ear wired headphones', 10000)
  const stronger = run(input('similar'), [weak, sony])
  assert.equal(stronger.recommendations[0].candidate.title, sony.title)
  const pricey = listing('Bose Premium over-ear wireless ANC headphones', 34000,
    { brand: 'Bose', specifications: [{ name: 'Battery life', value: '20 hours' }] })
  const value = run(input('better_value'), [pricey, sony])
  assert.deepEqual(value.recommendations.map((item) => item.candidate.title), [sony.title])
  assert.match(run(input('similar'), [pricey]).recommendations[0].tradeoffs.join(' '), /Higher listed price|Shorter listed battery/)
  assert.equal(run(input('similar'), [listing('Unknown headphone model over-ear headphones', 10000,
    { price: undefined })]).recommendations.length, 0)
  assert.equal(run(input('similar'), [listing(headphones.title, 25000, { brand: 'Sony', model: 'WH-1000XM6' })])
    .recommendations.length, 0)
})

test('no valid result and duplicates stay explicit; cache keys change with constraints', () => {
  assert.equal(run(input('similar', { maxPrice: 1000 }), [sony]).recommendations.length, 0)
  assert.equal(run(input(), [sony, { ...sony, url: `${sony.url}?utm_source=ads` }]).recommendations.length, 1)
  const a = rec.normalizeRecommendationRequest(input('similar', { maxPrice: 20000 }))
  const b = rec.normalizeRecommendationRequest(input('similar', { maxPrice: 15000 }))
  assert.notEqual(rec.recommendationCacheKey(a, 'test'), rec.recommendationCacheKey(b, 'test'))
  const result = rec.rankRecommendations(a, [sony], 'test', now)
  assert.equal(rec.freshRecommendation(result, a, now + rec.RECOMMENDATION_TTL_MS - 1), true)
  assert.equal(rec.freshRecommendation(result, a, now + rec.RECOMMENDATION_TTL_MS), false)
  assert.equal(rec.validateRecommendationResult(result, b), undefined)
})

test('comparison and Ask only use stated prices and specs', () => {
  const result = run(input(), [sony, sennheiser])
  const rows = rec.recommendationComparison(headphones, result.recommendations)
  assert.ok(rows.some((row) => row.label === 'Battery life' && row.values.includes('50h listed')))
  assert.match(rec.answerRecommendations('Which one has better battery life?', result), /50h/)
  assert.match(rec.answerRecommendations('Which options meet all my requirements?', result), /passed the stated hard filters/)
  assert.match(rec.answerRecommendations(`Why did you recommend ${sony.title}?`, result), /shown because/)
  assert.match(rec.answerRecommendations('What is the main tradeoff between these two?', result), /:/)
  const third = listing('Bose QuietComfort over-ear ANC headphones', 22000, { brand: 'Bose' })
  const three = run(input(), [sony, sennheiser, third])
  const selectedAnswer = rec.answerRecommendations('What is the main tradeoff between these two?', three,
    [sony.url, sennheiser.url])
  assert.match(selectedAnswer, /Sony ULT Wear/)
  assert.doesNotMatch(selectedAnswer, /Bose QuietComfort/)
  assert.match(rec.recommendationComparisonSummary(headphones, result.recommendations), /Unknown means/)
})

test('individual recommendations use existing Save, Apply and price tracking contracts', () => {
  const item = run(input(), [sony]).recommendations[0]
  const source = { type: 'product', title: headphones.title, url: headphones.normalizedUrl,
    productId: headphones.sourceId }
  const draft = rec.analysisDraft(source, `Alternative: ${item.candidate.title}`, rec.recommendationSummary(item))
  assert.match(draft.content, /Listing:/)
  assert.equal(draft.source.productId, headphones.sourceId)
  const apply = rec.validateApplyRequest({ projectId: 'project-1', source: { sourceId: 'insight:product',
    type: 'insight', title: draft.title, url: source.url }, sourceContent: draft.content,
  project: { name: 'Amari Chocolatier', context: 'Packaging product research' }, relevantSavedInsights: [] })
  assert.ok(apply)
  const page = { status: 'connected', pageType: 'ecommerce_product', title: headphones.title,
    url: headphones.url, hostname: 'shop.example', tabId: 1 }
  const content = { status: 'ready', content: { url: headphones.url, shopping: { product: headphones } } }
  const focused = rec.createApplyRequest({ kind: 'insight', title: draft.title, content: draft.content,
    source }, { id: 'project-1', name: 'Amari Chocolatier' }, page, content,
  { status: 'idle' }, { status: 'idle' }, [])
  assert.match(focused.sourceContent, /Listing:/)
  assert.equal(focused.source.type, 'insight')
  const document = rec.candidateProductDocument(item.candidate)
  assert.ok(rec.validateProductDocument(document))
  const tracked = rec.createTrackingRecord('guest', { document, mode: 'same_retailer', rule: { type: 'history_only' } }, now)
  assert.equal(tracked.snapshots[0].amount, item.candidate.price.amount)
  assert.equal(tracked.product.sourceProductId, document.sourceId)
})

test('server calls only product search once and rejects malformed or failed provider results', async () => {
  let calls = 0
  const provider = { name: 'test', async search(query, current, _signal, purpose) {
    calls++; assert.equal(purpose, 'recommendations'); assert.equal(current.sourceId, headphones.sourceId)
    assert.ok(query.text.includes('headphones')); return [sony]
  } }
  const result = await rec.recommendProducts(input(), provider, new AbortController().signal)
  assert.equal(calls, 1)
  assert.equal(result.recommendations.length, 1)
  assert.ok(rec.parseRecommendationRequest(input()))
  assert.equal(rec.parseRecommendationRequest({ ...input(), constraints: { maxPrice: 'cheap' } }), undefined)
  await assert.rejects(rec.recommendProducts(input(), { name: 'bad', async search() { return [null] } },
    new AbortController().signal), /malformed recommendations/)
  await assert.rejects(rec.recommendProducts(input(), { name: 'offline', async search() { throw new Error('Provider offline') } },
    new AbortController().signal), /Provider offline/)
})

test('provider recommendation mode resolves alternative sellers and available specifications', async () => {
  const requests = []
  const provider = new rec.SerpApiShoppingProvider('test-placeholder', async (url) => {
    requests.push(url.searchParams.get('engine'))
    if (url.searchParams.get('engine') === 'google_shopping') return Response.json({ shopping_results: [
      { product_id: '12345', title: sennheiser.title, source: 'Shopping', price: '₹19,000' },
    ] })
    return Response.json({ product_results: { title: sennheiser.title,
      specifications: [{ name: 'Battery life', value: '50 hours' }] },
    sellers_results: { online_sellers: [{ name: 'Audio Store', direct_link: sennheiser.url,
      price: '₹19,000' }] } })
  })
  const result = await rec.recommendProducts(input('better_specs'), provider, new AbortController().signal)
  assert.deepEqual(requests, ['google_shopping', 'google_product'])
  assert.equal(result.recommendations[0].candidate.specifications[0].value, '50 hours')
})
