import assert from 'node:assert/strict'
import { test } from 'node:test'
import { build } from 'esbuild'
import { readFile } from 'node:fs/promises'

const bundle = await build({ stdin: { contents: `
  export { extractProduct, findStructuredProduct, parsePrice, parseRating, parseReviewCount } from './src/content/extractProduct.ts'
  export { normalizeProductUrl, productSourceId, productContentIdentity } from './src/shopping/identity.ts'
  export { retailerFor } from './src/shopping/retailers.ts'
  export { validateProductDocument, validateProductAnalysis } from './src/shopping/validation.ts'
  export { analyzeProduct, productAnalysisInput } from './server/productAnalysis.ts'
  export { getSourceIdentity, getAskContext } from './src/ask/context.ts'
  export { conversationReducer, emptyConversation } from './src/ask/conversation.ts'
  export { validateAskRequest } from './src/ask/validation.ts'
  export { retrieveContext } from './server/retrieval.ts'
  export { answerQuestion } from './server/ask.ts'
  export { sourceFromCurrentPage, manualSourceDraft } from './src/saved/create.ts'
  export { insightFingerprint } from './src/saved/storage.ts'
  export { normalizedSourceUrl, rowToSource } from './src/cloud/mappers.ts'
  export { createApplyRequest } from './src/apply/create.ts'
  export { validateApplyRequest } from './src/apply/validation.ts'
  export { applyToProject } from './server/apply.ts'
  export { buildMemoryCandidates } from './server/memory/items.ts'
`, resolveDir: process.cwd(), sourcefile: 'shopping-test-entry.ts' }, bundle: true, write: false,
  format: 'esm', platform: 'node' })
const shop = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`)

const productUrl = 'https://www.amazon.in/dp/B012345678?variant=blue&utm_source=newsletter&tag=affiliate'
const normalizedUrl = 'https://www.amazon.in/dp/B012345678?variant=blue'
const product = { sourceId: 'product:amazon.in:b012345678?variant=blue', url: productUrl,
  normalizedUrl, retailer: 'Amazon', title: 'Sample running shoe', brand: 'Sample Brand',
  price: { amount: 1299, currency: 'INR', display: '₹1,299.00' }, availability: 'In Stock', sku: 'B012345678',
  features: ['Lightweight upper'], specifications: [{ name: 'Material', value: 'Mesh' }],
  variants: [{ name: 'Color', values: ['Blue'] }], images: ['https://example.com/shoe.jpg'], extractedAt: Date.now() }
const analysis = { overview: 'A mesh running shoe listed at ₹1,299.',
  strengths: [{ title: 'Lightweight upper', explanation: 'The listing describes a mesh upper.' }],
  considerations: [{ title: 'Durability unknown', explanation: 'The listing does not establish durability.' }],
  bestFor: ['Buyers seeking a mesh upper'],
  notIdealFor: [], keySpecifications: [{ name: 'Material', value: 'Mesh' }],
  valueNotes: [{ title: 'Listed price', explanation: 'The listed price is ₹1,299.' }],
  questionsBeforeBuying: ['Is the size available?'] }

function fakeDom(url, scripts = [], metas = {}, text = {}, lists = {}) {
  const old = { document: globalThis.document, location: globalThis.location }
  globalThis.location = new URL(url)
  globalThis.document = {
    querySelectorAll(selector) {
      if (selector === 'script[type="application/ld+json"]') return scripts.map((entry) => ({ textContent: JSON.stringify(entry) }))
      if (selector.includes('schema.org/Product')) return []
      if (selector in lists) return lists[selector]
      return []
    },
    querySelector(selector) {
      if (selector in metas) return typeof metas[selector] === 'object' ? metas[selector] : { content: metas[selector] }
      if (selector in text) return { textContent: text[selector] }
      return null
    },
  }
  return () => { globalThis.document = old.document; globalThis.location = old.location }
}

test('recognizes structured product data and avoids listing item-list false positives', () => {
  const structured = { '@context': 'https://schema.org', '@graph': [{ '@type': 'BreadcrumbList' },
    { '@type': 'Product', name: 'Sample running shoe', sku: 'B012345678', brand: { name: 'Sample Brand' },
      offers: { price: '1299.00', priceCurrency: 'INR', availability: 'https://schema.org/InStock',
        priceSpecification: { priceType: 'https://schema.org/ListPrice', price: '1999.00' } },
      aggregateRating: { ratingValue: '4.4', reviewCount: '1,234' },
      additionalProperty: [{ name: 'Material', value: 'Mesh' }] }] }
  let restore = fakeDom(productUrl, [structured])
  try { const result = shop.extractProduct(); assert.equal(result.kind, 'ecommerce_product');
    assert.equal(result.product.sourceId, product.sourceId); assert.equal(result.product.price.amount, 1299);
    assert.equal(result.product.specifications[0].value, 'Mesh'); assert.equal(result.product.rating, 4.4)
    assert.equal(result.product.originalPrice.amount, 1999)
    assert.equal(result.product.reviewCount, 1234) } finally { restore() }
  restore = fakeDom('https://www.flipkart.com/search?q=shoes', [{ '@type': 'ItemList',
    itemListElement: [{ '@type': 'Product', name: 'A shoe' }] }])
  try { assert.equal(shop.extractProduct().kind, 'ecommerce_search'); assert.equal(shop.extractProduct().product, undefined) }
  finally { restore() }
})

test('store fallback handles a product and category without fabricating missing fields', () => {
  let restore = fakeDom('https://www.flipkart.com/shoe/p/itm123?pid=BLUE&utm_medium=email', [], {},
    { '.VU-ZEz': 'Blue running shoe', '.Nx9bqj': '₹1,499' })
  try { const found = shop.extractProduct(); assert.equal(found.kind, 'ecommerce_product');
    assert.equal(found.product.price.amount, 1499); assert.equal(found.product.brand, undefined) }
  finally { restore() }
  restore = fakeDom('https://www.nike.com/in/w/shoes-abc', [])
  try { assert.equal(shop.extractProduct().kind, 'ecommerce_other') } finally { restore() }
})

test('generic store DOM fallback requires product path, title, price and image', () => {
  let restore = fakeDom('https://shop.example.com/products/canvas-bag', [],
    { 'meta[property="og:image"]': 'https://shop.example.com/bag.jpg' },
    { 'main h1': 'Canvas bag', '[itemprop="price"]': '$24.00' })
  try { const found = shop.extractProduct(); assert.equal(found.kind, 'ecommerce_product')
    assert.equal(found.product.price.amount, 24); assert.equal(found.product.price.currency, 'USD') }
  finally { restore() }
  restore = fakeDom('https://shop.example.com/collections/bags', [], {}, { 'main h1': 'Bags' })
  try { assert.equal(shop.extractProduct().kind, 'ecommerce_listing') } finally { restore() }
})

test('normalizes tracking while retaining variant identity and validates structured data', () => {
  assert.equal(shop.normalizeProductUrl(productUrl), normalizedUrl)
  assert.equal(shop.productSourceId('amazon.in', normalizedUrl, 'B012345678'), product.sourceId)
  assert.notEqual(shop.productSourceId('amazon.in', normalizedUrl.replace('blue', 'red'), 'B012345678'), product.sourceId)
  assert.equal(shop.parsePrice('₹1,299.00').amount, 1299)
  assert.equal(shop.parsePrice('₹1,299.00').currency, 'INR')
  assert.equal(shop.parsePrice('$35.00').currency, 'USD')
  assert.equal(shop.parsePrice('1.299,00 €').amount, 1299)
  assert.equal(shop.parsePrice('1.299,00 €').currency, 'EUR')
  assert.equal(shop.parsePrice('₹1,299.00 20% off').amount, 1299)
  assert.equal(shop.parseRating('4.4 out of 5 stars'), 4.4)
  assert.equal(shop.parseReviewCount('1,234 ratings'), 1234)
  assert.equal(shop.validateProductDocument(product)?.sourceId, product.sourceId)
  assert.equal(shop.validateProductDocument({ ...product, price: { amount: -1, display: '-1' } }), undefined)
  assert.equal(shop.validateProductAnalysis(analysis)?.strengths.length, 1)
  assert.equal(shop.validateProductAnalysis({ ...analysis, overview: '' }), undefined)
  assert.notEqual(shop.productContentIdentity(product), shop.productContentIdentity({ ...product,
    price: { ...product.price, amount: 1499 } }))
  assert.equal(shop.retailerFor('www.puma.com').name, 'Puma')
  assert.equal(shop.normalizedSourceUrl({ type: 'product', title: product.title, url: normalizedUrl, productId: product.sourceId }), product.sourceId)
  assert.equal(shop.rowToSource({ type: 'product', title: product.title, url: normalizedUrl,
    normalized_url: product.sourceId, video_id: null, channel: null }).productId, product.sourceId)
})

test('cloud migration permits product sources while preserving existing source types', async () => {
  const sql = await readFile('supabase/migrations/20260928000003_product_sources.sql', 'utf8')
  for (const type of ['youtube', 'article', 'webpage', 'x', 'product']) assert.ok(sql.includes(`'${type}'`))
})

test('canonical URL retains selected variants, and apparel options are grouped without duplicates', () => {
  const url = 'https://www.myntra.com/shirt/123456?size=M&utm_source=ads'
  const structured = { '@type': 'Product', name: 'Cotton shirt', sku: '123456', color: 'Blue',
    offers: { price: '899', priceCurrency: 'INR' }, featureList: ['Cotton fabric', 'cotton fabric'],
    additionalProperty: [{ name: 'Fabric', value: 'Cotton' }, { name: 'fabric', value: 'Cotton' }] }
  const restore = fakeDom(url, [structured], { 'link[rel~="canonical"]': { href: 'https://www.myntra.com/shirt/123456?utm_campaign=x' } }, {}, {
    'select[name*="Size" i] option, [data-testid*="Size" i] button': [{ textContent: 'M' }, { textContent: 'L' }, { textContent: 'M' }],
  })
  try {
    const found = shop.extractProduct().product
    assert.equal(found.normalizedUrl, 'https://www.myntra.com/shirt/123456?size=M')
    assert.deepEqual(found.variants.find((v) => v.name === 'Size').values, ['M', 'L'])
    assert.deepEqual(found.variants.find((v) => v.name === 'Color').values, ['Blue'])
    assert.deepEqual(found.features, ['Cotton fabric'])
    assert.equal(found.specifications.length, 1)
  } finally { restore() }
})

test('missing price and unavailable product remain usable without a fabricated price', () => {
  const restore = fakeDom('https://www.amazon.in/dp/B012345678', [], {},
    { '#productTitle': 'Unavailable camera', '#availability span': 'Currently unavailable' })
  try { const found = shop.extractProduct(); assert.equal(found.kind, 'ecommerce_product')
    assert.equal(found.product.price, undefined); assert.equal(found.product.availability, 'Currently unavailable') }
  finally { restore() }
})

test('product Analyze uses one structured provider call and rejects malformed output', async () => {
  let calls = 0
  const provider = { modelName: 'test-model', generate: async (_system, input, _signal, onRequest, output) => {
    calls++; onRequest?.(); assert.equal(output.name, 'product_analysis');
    assert.ok(!input.includes('utm_source')); assert.ok(!input.includes('extractedAt')); return analysis } }
  const result = await shop.analyzeProduct(product, provider, new AbortController().signal)
  assert.equal(result.strengths.length, 1); assert.equal(calls, 1)
  await assert.rejects(() => shop.analyzeProduct(product, { generate: async () => ({ overview: '' }) },
    new AbortController().signal), /malformed/)
})

test('product Ask, Save, and Apply stay grounded in structured source and require intentional Save', async () => {
  const page = { status: 'connected', pageType: 'ecommerce_product', title: product.title,
    url: productUrl, hostname: 'amazon.in', tabId: 5 }
  const content = { status: 'ready', content: { url: productUrl, title: product.title, mainText: 'Unrelated raw page text',
    shopping: { kind: 'ecommerce_product', product } } }
  const empty = { status: 'unavailable' }
  const context = shop.getAskContext(page, content, empty, { status: 'idle' })
  assert.equal(context.status, 'ready'); assert.equal(context.source.kind, 'product')
  assert.equal(shop.getSourceIdentity(page, content), product.sourceId)
  const nextProduct = { ...product, sourceId: product.sourceId.replace('blue', 'red') }
  assert.notEqual(shop.getSourceIdentity(page, { status: 'ready', content: { ...content.content,
    shopping: { kind: 'ecommerce_product', product: nextProduct } } }), product.sourceId)
  const ask = shop.validateAskRequest({ question: 'What material?', source: context.source })
  assert.equal(ask.source.document.sourceId, product.sourceId)
  const retrieved = shop.retrieveContext(ask)
  assert.ok(retrieved.excerpts[0].includes('Mesh')); assert.ok(!retrieved.excerpts[0].includes('Unrelated raw page text'))
  const answer = await shop.answerQuestion(ask, { generate: async (_system, _input, _signal, _callback, output) => {
    assert.equal(output.name, 'product_answer'); return { answer: 'The listing says mesh.' } } }, new AbortController().signal)
  assert.equal(answer.content, 'The listing says mesh.')
  const source = shop.sourceFromCurrentPage(page, content)
  assert.equal(source.type, 'product'); assert.equal(source.productId, product.sourceId)
  const draft = shop.manualSourceDraft(source, content, { status: 'idle' })
  assert.ok(draft.content.includes('Mesh'))
  assert.equal(shop.insightFingerprint(draft), shop.insightFingerprint({ ...draft, source: { ...source,
    url: normalizedUrl + '&utm_campaign=other' } }))
  const project = { id: 'p1', name: 'Running', goals: ['Assess fit'], createdAt: 1, updatedAt: 1 }
  const applied = shop.createApplyRequest({ kind: 'current' }, project, page, content, empty,
    { status: 'idle' }, [])
  assert.equal(applied.source.type, 'product'); assert.equal(applied.productDocument.sourceId, product.sourceId)
  assert.equal(shop.validateApplyRequest(applied)?.source.type, 'product')
  const result = await shop.applyToProject(applied, { generate: async () => ({ summary: 'Assess fit for running.',
    applications: [], experiments: [], metrics: [], risksOrCaveats: [], nextActions: [] }) }, new AbortController().signal)
  assert.equal(result.summary, 'Assess fit for running.')
})

test('Memory receives product knowledge only after it is intentionally saved', () => {
  const sourceRow = { id: 'source-1', title: product.title, url: normalizedUrl, type: 'product', normalized_url: product.sourceId }
  const empty = shop.buildMemoryCandidates({ projects: [], sources: [sourceRow], insights: [], relations: [], applied: [] })
  assert.deepEqual(empty, [])
  const stored = shop.buildMemoryCandidates({ projects: [], sources: [sourceRow], relations: [], applied: [],
    insights: [{ id: 'insight-1', title: 'Mesh upper', content: 'The listing specifies a mesh upper.',
      source_id: 'source-1', origin: 'analysis', updated_at: '2026-09-28T00:00:00Z' }] })
  assert.equal(stored.length, 1); assert.equal(stored[0].metadata.productId, product.sourceId)
})

test('pending Ask question survives initial product detection but clears on a different variant', () => {
  const initial = shop.conversationReducer(shop.emptyConversation(`webpage:${normalizedUrl}`),
    { type: 'enqueue', sourceKey: `webpage:${normalizedUrl}`, id: 'q1', question: 'What material?' })
  const detected = shop.conversationReducer(initial, { type: 'scope', sourceKey: product.sourceId, preservePending: true })
  assert.equal(detected.pending[0].question, 'What material?')
  const changed = shop.conversationReducer(detected, { type: 'scope', sourceKey: product.sourceId.replace('blue', 'red') })
  assert.deepEqual(changed.messages, []); assert.deepEqual(changed.pending, [])
})
