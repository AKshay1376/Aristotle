import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFile } from 'node:fs/promises'
import { build } from 'esbuild'
import { EventEmitter } from 'node:events'

const bundle = await build({ stdin: { sourcefile: 'security-test-entry.ts', resolveDir: process.cwd(), contents: `
  export { isTrustedPanelSender } from './src/browser/messageSender.ts'
  export { validateProviderUrl } from './server/ai/registry.ts'
  export { openRetailerListing } from './src/shopping/comparison/open.ts'
  export { createPublicLookup, isPublicAddress, fetchPublicEndpoint } from './server/ai/providers/publicEndpoint.ts'
  export { safeDiagnostic, debugLog } from './server/debug.ts'
  export { fetchWithoutRedirects } from './src/security/fetch.ts'
  export { captureStorageScope, setStorageUserId } from './src/cloud/scope.ts'
  export { createProject } from './src/projects/storage.ts'
  export { saveInsight } from './src/saved/storage.ts'
  export { recordDeletion } from './src/cloud/tombstones.ts'
  export { queueAppliedResult } from './src/cloud/appliedQueue.ts'
  export { importGuestData } from './src/cloud/migration.ts'
` }, bundle: true, write: false, format: 'esm', platform: 'node' })
const security = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`)
const extensionId = 'a'.repeat(32)
const panelUrl = `chrome-extension://${extensionId}/index.html`

test('only packaged Aristotle UI can send privileged internal messages', () => {
  assert.equal(security.isTrustedPanelSender({ id: extensionId, url: panelUrl }, extensionId), true)
  assert.equal(security.isTrustedPanelSender({ id: extensionId,
    url: `chrome-extension://${extensionId}/floating.html?ticket=12345678-1234-4123-8123-123456789abc` }, extensionId), true)
  for (const sender of [
    { id: extensionId, url: panelUrl, origin: 'null' },
    { id: extensionId, url: panelUrl, origin: 'https://hostile.example' },
    { id: 'b'.repeat(32), url: panelUrl },
    { id: extensionId, url: `https://example.com/index.html` },
    { id: extensionId, url: `chrome-extension://${extensionId}/other.html` },
    { id: extensionId, url: `https://example.com/?next=${encodeURIComponent(panelUrl)}` },
    { id: extensionId },
    { id: extensionId, url: `chrome-extension://${extensionId}/floating.html` },
    { id: extensionId, url: `chrome-extension://${extensionId}/floating.html?ticket=forged` },
    { id: extensionId, url: `chrome-extension://${extensionId}/floating.html?ticket=12345678-1234-4123-8123-123456789abc&extra=1` },
    undefined,
  ]) assert.equal(security.isTrustedPanelSender(sender, extensionId), false)
})

test('configured provider URLs reject metadata and private-address destinations', () => {
  for (const url of [
    'https://169.254.169.254/latest/meta-data', 'https://10.0.0.2/v1',
    'https://[fc00::1]/v1', 'https://metadata.google.internal/v1',
    'https://service.local/v1', 'http://api.example.com/v1',
    'file:///etc/passwd', 'https://api.example.com:0/v1',
    'https://user:password@api.example.com/v1',
    'http://localhost:8000/v1', 'https://127.0.0.1:8765/v1',
    'javascript:alert(1)', 'data:text/plain,provider', 'ftp://api.example.com/v1',
  ]) assert.throws(() => security.validateProviderUrl(url))
  assert.equal(security.validateProviderUrl('https://api.example.com/v1'), 'https://api.example.com/v1')
  assert.equal(security.validateProviderUrl('http://127.0.0.1:11434', true), 'http://127.0.0.1:11434')
  assert.equal(security.validateProviderUrl('http://localhost:11434', true), 'http://localhost:11434')
  assert.equal(security.validateProviderUrl('http://[::1]:11434', true), 'http://[::1]:11434')
  assert.throws(() => security.validateProviderUrl('https://api.example.com/v1', true))
  assert.throws(() => security.validateProviderUrl('http://127.0.0.1:11434/v1', true))
})

test('public provider DNS rejects private, mapped, mixed, and rebinding addresses before connecting', async () => {
  for (const address of ['127.0.0.1', '10.1.1.1', '172.20.0.1', '192.168.1.1', '169.254.169.254',
    '100.64.0.1', '0.0.0.0', '224.0.0.1', '::1', '::', 'fc00::1', 'fe80::1', '::ffff:8.8.8.8',
    '::ffff:127.0.0.1', '2002:7f00:1::', '2001:db8::1'])
    assert.equal(security.isPublicAddress(address), false, address)
  for (const address of ['8.8.8.8', '1.1.1.1', '2606:4700:4700::1111'])
    assert.equal(security.isPublicAddress(address), true, address)
  let resolutions = 0
  const lookup = security.createPublicLookup((_host, _options, done) => {
    resolutions++
    done(null, resolutions === 1 ? [{ address: '1.1.1.1', family: 4 }] :
      [{ address: '1.1.1.1', family: 4 }, { address: '10.0.0.1', family: 4 }])
  })
  const resolve = () => new Promise((done, reject) => lookup('provider.example', { all: true },
    (error, addresses) => error ? reject(error) : done(addresses)))
  assert.deepEqual(await resolve(), [{ address: '1.1.1.1', family: 4 }])
  await assert.rejects(resolve(), /blocked destination/)
  assert.equal(resolutions, 2)
})

test('Supabase fetch rejects redirects even if a caller tries to enable them', async () => {
  const original = globalThis.fetch
  let options
  globalThis.fetch = async (_url, init) => { options = init; return new Response('{}') }
  try {
    await security.fetchWithoutRedirects('https://project.supabase.co/rest/v1/projects',
      { redirect: 'follow', headers: { Authorization: 'Bearer placeholder-only' } })
    assert.equal(options.redirect, 'error')
    assert.equal(options.headers.Authorization, 'Bearer placeholder-only')
  } finally { globalThis.fetch = original }
})

test('compatible transport blocks redirects and oversized responses and safely handles empty responses', async () => {
  let sent = 0
  const transport = (status, text) => (_url, options, callback) => {
    sent++
    assert.equal(options.agent, false)
    assert.equal(typeof options.lookup, 'function')
    const req = new EventEmitter()
    req.destroy = (error) => req.emit('error', error)
    req.end = () => queueMicrotask(() => {
      const response = new EventEmitter()
      response.statusCode = status
      callback(response)
      response.emit('data', Buffer.from(text))
      response.emit('end')
    })
    return req
  }
  const request = (status, text) => security.fetchPublicEndpoint('https://compatible.example/v1/chat/completions',
    { Authorization: 'Bearer placeholder-only' }, '{}', new AbortController().signal, transport(status, text))
  await assert.rejects(request(302, ''), /redirect rejected/)
  assert.equal(sent, 1)
  await assert.rejects(request(200, 'x'.repeat(4_000_001)), /too large/)
  assert.equal((await request(204, '')).status, 204)
  assert.deepEqual(await (await request(200, '{"answer":"ok"}')).json(), { answer: 'ok' })
})

test('debug logs redact all configured credentials, bearer tokens, and provider echoes', () => {
  const names = ['ATREUS_DEBUG', 'GEMINI_API_KEY', 'OPENAI_API_KEY']
  const previous = Object.fromEntries(names.map((name) => [name, process.env[name]]))
  const original = console.debug
  const lines = []
  process.env.ATREUS_DEBUG = 'true'
  process.env.GEMINI_API_KEY = 'placeholder-gemini-secret'
  process.env.OPENAI_API_KEY = 'placeholder-openai-secret'
  console.debug = (line) => lines.push(line)
  try {
    const message = 'provider echoed placeholder-gemini-secret and placeholder-openai-secret; Authorization: Bearer private-jwt; password=hunter-placeholder'
    security.debugLog('Gemini', message)
    assert.ok(lines[0].includes('[redacted]'))
    for (const secret of ['placeholder-gemini-secret', 'placeholder-openai-secret', 'private-jwt', 'hunter-placeholder'])
      assert.ok(!lines[0].includes(secret))
    assert.equal(security.safeDiagnostic('HTTP 429: quota exceeded', ''), 'HTTP 429: quota exceeded')
  } finally {
    console.debug = original
    for (const name of names) {
      if (previous[name] === undefined) delete process.env[name]
      else process.env[name] = previous[name]
    }
  }
})

test('a captured account scope stays invalid after switching away and back', () => {
  try {
    security.setStorageUserId('user-a')
    const scope = security.captureStorageScope()
    assert.equal(scope.key('legacy'), 'legacy:user-a')
    security.setStorageUserId('user-b')
    security.setStorageUserId('user-a')
    assert.equal(scope.isCurrent(), false)
    assert.throws(scope.assertCurrent, /Account changed/)
  } finally { security.setStorageUserId(undefined) }
})

test('in-flight and queued mutations never copy user A data into user B storage', async () => {
  const previousChrome = globalThis.chrome
  const draft = { title: 'Private insight', content: 'Private content', origin: 'page',
    source: { type: 'webpage', title: 'Source', url: 'https://example.com/' } }
  for (const operation of [
    () => security.saveInsight(draft), () => security.createProject({ name: 'Private project' }),
    () => security.recordDeletion('insights', 'old-id'),
    () => security.queueAppliedResult({ id: 'old-id' }),
    () => security.importGuestData('user-a'),
  ]) {
    let release, entered
    const started = new Promise((done) => { entered = done })
    const pending = new Promise((done) => { release = done })
    const writes = []
    globalThis.chrome = { storage: { local: {
      async get(keys) { entered(); await pending; return Object.fromEntries(
        (Array.isArray(keys) ? keys : [keys]).map((key) => [key, []])) },
      async set(items) { writes.push(items) },
    } } }
    security.setStorageUserId('user-a')
    const work = operation()
    await started
    security.setStorageUserId('user-b')
    release()
    await assert.rejects(work)
    assert.deepEqual(writes, [])
  }
  try {
    security.setStorageUserId('user-a')
    let release, entered
    const started = new Promise((done) => { entered = done })
    const pending = new Promise((done) => { release = done })
    let reads = 0
    globalThis.chrome = { storage: { local: {
      async get(key) { reads++; entered(); await pending; return { [key]: [] } },
      async set() { assert.fail('stale writes must not execute') },
    } } }
    const first = security.createProject({ name: 'First' })
    const queued = security.createProject({ name: 'Queued' })
    await started
    security.setStorageUserId('user-b')
    release()
    await Promise.all([assert.rejects(first), assert.rejects(queued)])
    assert.equal(reads, 1)
  } finally {
    globalThis.chrome = previousChrome
    security.setStorageUserId(undefined)
  }
})

test('retailer Open action rejects script, data, and local URLs at the final boundary', async () => {
  const created = []
  const previousChrome = globalThis.chrome
  globalThis.chrome = { tabs: { async create(options) { created.push(options.url) } } }
  try {
    for (const url of ['javascript:alert(1)', 'data:text/html,<script>alert(1)</script>',
      'file:///etc/passwd', 'http://127.0.0.1/private', 'http://[::1]/private',
      'https://169.254.169.254/private', 'https://user:pass@shop.example/p']) {
      assert.equal(await security.openRetailerListing(url), false)
    }
    assert.equal(created.length, 0)
    assert.equal(await security.openRetailerListing('https://shop.example/p?utm_source=ad&size=9'), true)
    assert.deepEqual(created, ['https://shop.example/p?size=9'])
  } finally { globalThis.chrome = previousChrome }
})

test('Memory visibility migration keeps invoker ownership and hides deleted sources', async () => {
  const sql = await readFile('supabase/migrations/20260930000005_memory_visibility.sql', 'utf8')
  assert.match(sql, /security invoker/i)
  assert.match(sql, /m\.user_id = \(select auth\.uid\(\)\)/)
  assert.match(sql, /s\.user_id = m\.user_id and s\.deleted_at is null/)
  assert.match(sql, /p\.user_id = m\.user_id and p\.deleted_at is null/)
  assert.match(sql, /grant execute on function public\.search_memory[^;]+to authenticated/s)
})

test('all user tables have owner-scoped read/write policies and cross-user relations use composite keys', async () => {
  const files = ['20260928000000_initial_cloud.sql', '20260928000001_semantic_memory.sql',
    '20260929000004_price_tracking.sql']
  const sql = (await Promise.all(files.map((file) => readFile(`supabase/migrations/${file}`, 'utf8')))).join('\n')
  for (const table of ['profiles', 'projects', 'saved_insights', 'sources', 'project_insights',
    'applied_results', 'memory_items', 'tracked_products', 'price_snapshots', 'price_alerts', 'alert_events']) {
    assert.match(sql, new RegExp(`alter table public\\.${table} enable row level security`, 'i'))
    const policy = sql.match(new RegExp(`create policy ${table}_owner[^;]+;`, 'is'))?.[0]
    assert.ok(policy, table)
    assert.match(policy, /for all to authenticated/i)
    assert.match(policy, /using\s*\([^;]*auth\.uid\(\)/i)
    assert.match(policy, /with check\s*\([^;]*auth\.uid\(\)/i)
  }
  for (const [key, table] of [['source_id', 'sources'], ['project_id', 'projects'],
    ['insight_id', 'saved_insights'], ['tracked_product_id', 'tracked_products'], ['alert_id', 'price_alerts']]) {
    assert.match(sql, new RegExp(`foreign key \\(${key}, user_id\\) references public\\.${table}\\(id, user_id\\)`, 'i'))
  }
})
