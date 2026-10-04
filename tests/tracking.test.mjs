import assert from 'node:assert/strict'
import { test } from 'node:test'
import { build } from 'esbuild'
import { readFile } from 'node:fs/promises'

const bundle = await build({ stdin: { contents: `
  export { createTrackingRecord, startTracking, checkTrackedProduct, setTrackingEnabled, acknowledgeEvents, CHECK_CADENCE_MS } from './server/shopping/tracking/tracker.ts'
  export { alertCondition, evaluateAlerts } from './server/shopping/tracking/alerts.ts'
  export { shouldInsertSnapshot, SNAPSHOT_HEARTBEAT_MS } from './server/shopping/tracking/snapshots.ts'
  export { selectListing } from './server/shopping/tracking/selection.ts'
  export { runDueChecks } from './server/shopping/tracking/scheduler.ts'
  export { handleTrackingAction } from './server/shopping/tracking/api.ts'
  export { historyStats } from './src/shopping/tracking/history.ts'
  export { answerPriceHistory } from './src/shopping/tracking/answers.ts'
  export { notificationPayload } from './extension/priceNotifications.ts'
  export { trackingRequest } from './src/shopping/tracking/client.ts'
`, resolveDir: process.cwd(), sourcefile: 'tracking-test-entry.ts' }, bundle: true, write: false,
format: 'esm', platform: 'node', define: {
  'import.meta.env.VITE_SUPABASE_URL': 'undefined',
  'import.meta.env.VITE_SUPABASE_ANON_KEY': 'undefined',
} })
const track = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`)

const now = Date.now()
const product = { sourceId: 'product:shop.example:sku-a', url: 'https://shop.example/p/phone',
  normalizedUrl: 'https://shop.example/p/phone', retailer: 'Shop',
  title: 'Apple iPhone 17 256GB Black', brand: 'Apple', model: 'iPhone 17', sku: 'SKU-A',
  price: { amount: 12999, currency: 'INR', display: '₹12,999' },
  selectedVariants: { storage: '256GB', color: 'Black' },
  features: [], specifications: [], variants: [], images: [], extractedAt: now }
const candidate = (overrides = {}) => ({ id: 'offer-1', retailer: 'Shop', title: product.title,
  url: 'https://shop.example/p/phone?variant=black', brand: 'Apple', model: 'iPhone 17',
  price: { amount: 11999, currency: 'INR', display: '₹11,999' },
  variants: { storage: '256GB', color: 'Black' }, extractedAt: now, sourceProvider: 'test', ...overrides })
function repo() {
  const records = new Map()
  return { records, async list(owner) { return [...records.values()].filter((item) => item.product.ownerId === owner) },
    async get(owner, id) { const item = records.get(id); return item?.product.ownerId === owner ? item : undefined },
    async put(owner, record) { assert.equal(owner, record.product.ownerId); records.set(record.product.id, record) },
    async remove(owner, id) { assert.equal(records.get(id)?.product.ownerId, owner); records.delete(id) } }
}
const provider = (...offers) => ({ name: 'test', async search() { return offers } })

test('opt-in creation seeds a real page observation and fixes the baseline', async () => {
  const storage = repo()
  const input = { document: product, mode: 'same_retailer', rule: { type: 'percentage_drop', percentageDrop: 10 } }
  const first = await track.startTracking('guest', input, storage, now)
  const again = await track.startTracking('guest', input, storage, now + 1000)
  assert.equal(first.product.id, again.product.id)
  assert.equal(first.product.baselineAmount, 12999)
  assert.equal(first.snapshots.length, 1)
  assert.equal(first.snapshots[0].matchConfidence, 'source')
  assert.equal(first.product.nextCheckAt - now, track.CHECK_CADENCE_MS)
  assert.equal(first.alerts[0].rule.percentageDrop, 10)
  const changed = await track.startTracking('guest', { ...input, rule: { type: 'target_price', targetAmount: 9500 } }, storage, now + 2000)
  assert.equal(changed.product.id, first.product.id)
  assert.equal(changed.product.baselineAmount, 12999)
  assert.equal(changed.alerts[0].rule.targetAmount, 9500)
})

test('target and percentage alerts cross once, reset, and preserve the starting baseline', () => {
  const record = track.createTrackingRecord('guest', { document: product, mode: 'same_retailer',
    rule: { type: 'target_price', targetAmount: 10000 } }, now)
  const price = (amount) => ({ ...record.snapshots[0], amount, capturedAt: now + amount })
  let first = track.evaluateAlerts(record.product, record.alerts, price(9999), record.snapshots[0], now + 1)
  assert.equal(first.events.length, 1)
  assert.equal(first.alerts[0].lastTriggeredAt, now + 1)
  let repeated = track.evaluateAlerts(record.product, first.alerts, price(9500), price(9999), now + 2)
  assert.equal(repeated.events.length, 0)
  let reset = track.evaluateAlerts(record.product, repeated.alerts, price(11000), price(9500), now + 3)
  assert.equal(reset.alerts[0].conditionMet, false)
  assert.equal(track.evaluateAlerts(record.product, reset.alerts, price(9900), price(11000), now + 4).events.length, 1)
  const percent = track.createTrackingRecord('guest', { document: product, mode: 'same_retailer',
    rule: { type: 'percentage_drop', percentageDrop: 10 } }, now)
  assert.equal(track.alertCondition(percent.alerts[0], percent.product, 11700), false)
  assert.equal(track.alertCondition(percent.alerts[0], percent.product, 11699), true)
  assert.equal(percent.product.baselineAmount, 12999)
})

test('snapshot insertion avoids duplicates but keeps price, availability, seller, URL and daily changes', () => {
  const first = track.createTrackingRecord('guest', { document: product, mode: 'same_retailer',
    rule: { type: 'history_only' } }, now).snapshots[0]
  assert.equal(track.shouldInsertSnapshot(first, { ...first, id: 'new', capturedAt: now + 1000 }), false)
  assert.equal(track.shouldInsertSnapshot(first, { ...first, amount: 12000 }), true)
  assert.equal(track.shouldInsertSnapshot(first, { ...first, availability: 'Out of stock' }), true)
  assert.equal(track.shouldInsertSnapshot(first, { ...first, seller: 'Seller B' }), true)
  assert.equal(track.shouldInsertSnapshot(first, { ...first, listingUrl: 'https://shop.example/new' }), true)
  assert.equal(track.shouldInsertSnapshot(first, { ...first, capturedAt: now + track.SNAPSHOT_HEARTBEAT_MS }), true)
})

test('variant, currency and stock checks reject unsafe observations', () => {
  const record = track.createTrackingRecord('guest', { document: product, mode: 'lowest_match',
    rule: { type: 'history_only' } }, now)
  assert.equal(track.selectListing(record.product, [candidate({ title: 'Apple iPhone 17 128GB Black', variants: { storage: '128GB', color: 'Black' } })]).status, 'no_match')
  assert.equal(track.selectListing(record.product, [candidate({ price: { amount: 100, currency: 'USD', display: '$100' } })]).status, 'currency_mismatch')
  assert.equal(track.selectListing(record.product, [candidate({ availability: 'Out of stock' })]).status, 'out_of_stock')
  assert.equal(track.selectListing(record.product, [candidate({ price: undefined })]).status, 'no_match')
})

test('same-retailer mode ignores cheaper other stores; lowest mode accepts only verified matches', async () => {
  const other = candidate({ retailer: 'Other', url: 'https://other.example/item', price: { amount: 9999, currency: 'INR', display: '₹9,999' } })
  const same = candidate({ price: { amount: 11999, currency: 'INR', display: '₹11,999' } })
  const local = track.createTrackingRecord('guest', { document: product, mode: 'same_retailer', rule: { type: 'history_only' } }, now)
  const lowest = track.createTrackingRecord('guest', { document: product, mode: 'lowest_match', rule: { type: 'history_only' } }, now)
  assert.equal(track.selectListing(local.product, [other, same]).listing.candidate.retailer, 'Shop')
  assert.equal(track.selectListing(lowest.product, [other, same]).listing.candidate.retailer, 'Other')
  assert.equal(track.selectListing(lowest.product, [candidate({ retailer: 'Cheap', title: 'Apple iPhone 17 256GB',
    variants: { storage: '256GB' }, price: { amount: 1, currency: 'INR', display: '₹1' } }), other]).listing.candidate.retailer, 'Other')
  const storage = repo(); await storage.put('guest', local)
  const updated = await track.checkTrackedProduct('guest', local.product.id, storage, provider(other, same), new AbortController().signal, now + 1000)
  assert.equal(updated.snapshots.at(-1).amount, 11999)
  assert.equal(updated.snapshots.length, 2)
})

test('manual check follows a new listing URL; provider failures preserve history and status', async () => {
  const storage = repo()
  const item = track.createTrackingRecord('guest', { document: product, mode: 'same_retailer', rule: { type: 'history_only' } }, now)
  await storage.put('guest', item)
  const moved = candidate({ url: 'https://shop.example/new-url' })
  const checked = await track.checkTrackedProduct('guest', item.product.id, storage, provider(moved), new AbortController().signal, now + 1000)
  assert.equal(checked.snapshots.at(-1).listingUrl, moved.url)
  const failed = await track.checkTrackedProduct('guest', item.product.id, storage,
    { name: 'broken', async search() { throw new Error('Provider offline') } }, new AbortController().signal, now + 2000)
  assert.equal(failed.snapshots.length, 2)
  assert.equal(failed.product.lastCheckStatus, 'provider_error')
  assert.equal(failed.product.lastCheckError, 'Provider offline')
})

test('scheduled due checks respect six-hour cadence, and pause/resume/delete are explicit', async () => {
  const storage = repo()
  const item = track.createTrackingRecord('guest', { document: product, mode: 'same_retailer', rule: { type: 'history_only' } }, now)
  await storage.put('guest', item)
  assert.equal(await track.runDueChecks('guest', storage, provider(candidate()), new AbortController().signal, now + 1000), 0)
  assert.equal(await track.runDueChecks('guest', storage, provider(candidate()), new AbortController().signal, now + track.CHECK_CADENCE_MS), 1)
  const paused = await track.setTrackingEnabled('guest', item.product.id, false, storage, now + 1)
  assert.equal(paused.product.trackingEnabled, false)
  assert.equal(await track.runDueChecks('guest', storage, provider(candidate()), new AbortController().signal, now + 2 * track.CHECK_CADENCE_MS), 0)
  const resumed = await track.setTrackingEnabled('guest', item.product.id, true, storage, now + 3)
  assert.equal(resumed.product.nextCheckAt, now + 3)
  await assert.rejects(track.handleTrackingAction('/api/tracking/delete', { id: item.product.id }, 'guest', storage,
    provider(candidate()), new AbortController().signal), /Confirm deletion/)
  await track.handleTrackingAction('/api/tracking/delete', { id: item.product.id, deleteHistory: true }, 'guest', storage,
    provider(candidate()), new AbortController().signal)
  assert.equal(await storage.get('guest', item.product.id), undefined)
})

test('overlapping scheduled runs do not spend provider quota twice', async () => {
  const storage = repo()
  const item = track.createTrackingRecord('guest', { document: product, mode: 'same_retailer',
    rule: { type: 'history_only' } }, now)
  await storage.put('guest', item)
  let release
  let started
  const gate = new Promise((done) => { release = done })
  const entered = new Promise((done) => { started = done })
  let calls = 0
  const slow = { name: 'slow', async search() { calls++; started(); await gate; return [candidate()] } }
  const first = track.runDueChecks('guest', storage, slow, new AbortController().signal, now + track.CHECK_CADENCE_MS)
  await entered
  assert.equal(await track.runDueChecks('guest', storage, slow, new AbortController().signal,
    now + track.CHECK_CADENCE_MS), 0)
  release()
  assert.equal(await first, 1)
  assert.equal(calls, 1)
})

test('history computes 30-day low/high and change only from recorded observations', () => {
  const item = track.createTrackingRecord('guest', { document: product, mode: 'same_retailer', rule: { type: 'history_only' } }, now)
  item.snapshots.push({ ...item.snapshots[0], id: 'later', amount: 9999, capturedAt: now + 2 * 24 * 60 * 60 * 1000 })
  const stats = track.historyStats(item, now + 3 * 24 * 60 * 60 * 1000)
  assert.equal(stats.low30, 9999)
  assert.equal(stats.lowAll, 9999)
  assert.equal(stats.high30, 12999)
  assert.equal(stats.changePercent, -23.1)
  assert.match(track.answerPriceHistory('Has this gotten cheaper?', item), /down 23\.1%/)
  assert.equal(track.historyStats(item, now + 40 * 24 * 60 * 60 * 1000).low30, undefined)
  assert.match(track.answerPriceHistory("What is the lowest price we've recorded?", item), /INR 9,999/)
})

test('Ask distinguishes all-time recorded low from the last 30 days', () => {
  const item = track.createTrackingRecord('guest', { document: product, mode: 'lowest_match',
    rule: { type: 'history_only' } }, now - 40 * 24 * 60 * 60 * 1000)
  item.snapshots[0].amount = 9000
  item.snapshots.push({ ...item.snapshots[0], id: 'recent', amount: 12000, retailer: 'Other', capturedAt: now })
  assert.equal(track.historyStats(item, now).low30, 12000)
  assert.match(track.answerPriceHistory("What is the lowest price we've recorded?", item), /INR 9,000/)
  assert.match(track.answerPriceHistory('What was the 30-day low?', item), /INR 12,000/)
  assert.match(track.answerPriceHistory('Which retailer currently has the lowest matching price?', item), /Other/)
})

test('notification payload is concise and delivery acknowledgement does not duplicate events', async () => {
  const storage = repo()
  const item = track.createTrackingRecord('guest', { document: product, mode: 'same_retailer',
    rule: { type: 'target_price', targetAmount: 12000 } }, now)
  await storage.put('guest', item)
  const checked = await track.checkTrackedProduct('guest', item.product.id, storage, provider(candidate()), new AbortController().signal, now + 1000)
  assert.equal(checked.events.length, 1)
  const payload = track.notificationPayload(checked.events[0])
  assert.equal(payload.title, 'Aristotle Price Alert')
  assert.match(payload.message, /Apple iPhone 17/)
  assert.match(payload.message, /Target reached/)
  assert.equal(await track.acknowledgeEvents('guest', [checked.events[0].id], storage, true), 1)
  assert.equal(await track.acknowledgeEvents('guest', [checked.events[0].id], storage, true), 0)
  const again = await track.checkTrackedProduct('guest', item.product.id, storage, provider(candidate()), new AbortController().signal, now + 2000)
  assert.equal(again.events.length, 1)
})

test('offline tracking requests report the server outage without inventing history', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async () => { throw new TypeError('connection refused') }
  try {
    await assert.rejects(track.trackingRequest('list', {}), /server is offline.*Cached history remains available/)
  } finally { globalThis.fetch = originalFetch }
})

test('migration scopes all four tables to owner and retains composite owner foreign keys', async () => {
  const sql = await readFile('supabase/migrations/20260929000004_price_tracking.sql', 'utf8')
  for (const table of ['tracked_products', 'price_snapshots', 'price_alerts', 'alert_events']) {
    assert.match(sql, new RegExp(`alter table public\\.${table} enable row level security`))
    assert.match(sql, new RegExp(`create policy ${table}_owner`))
  }
  assert.match(sql, /foreign key \(tracked_product_id, user_id\)/)
  assert.match(sql, /foreign key \(alert_id, user_id\)/)
  assert.match(sql, /unique \(id, user_id\)/)
  assert.match(sql, /auth\.uid\(\)\) = user_id/)
})
