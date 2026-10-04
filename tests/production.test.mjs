import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFile } from 'node:fs/promises'
import { build } from 'esbuild'

async function load(path) {
  const result = await build({ entryPoints: [path], bundle: true, write: false, platform: 'node', format: 'esm',
    packages: 'external', logLevel: 'silent' })
  // Resolve external Supabase from the project rather than a data-URL module.
  const code = result.outputFiles[0].text.replace(/from "@supabase\/supabase-js"/g,
    `from ${JSON.stringify(new URL('../node_modules/@supabase/supabase-js/dist/index.mjs', import.meta.url).href)}`)
  return import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`)
}
const { resolveBackendConfig, backendForTask, LOCAL_BACKEND_URL } = await load('src/config/backendConfig.ts')
const { parseRuntimeConfig, originAllowed } = await load('server/runtime.ts')
const { verifyCloudUser, AccountLimiter, publicErrorMessage, healthSummary, createReadinessProbe } = await load('server/production.ts')
const { withSchedulerLease } = await load('server/shopping/tracking/lease.ts')
const { databaseFetch, withDatabaseSignal } = await load('server/databaseTransport.ts')

const production = { NODE_ENV: 'production', PORT: '8080', VITE_SUPABASE_URL: 'https://project.example.com',
  VITE_SUPABASE_ANON_KEY: 'public-placeholder', ATREUS_SCHEDULER_ENABLED: 'false' }
test('development defaults to loopback; production requires a public HTTPS backend', () => {
  assert.deepEqual(resolveBackendConfig({}), { production: false, url: LOCAL_BACKEND_URL })
  assert.throws(() => resolveBackendConfig({ VITE_ATREUS_ENVIRONMENT: 'production' }))
  for (const url of ['http://api.example.com', 'https://localhost', 'https://127.0.0.1',
    'https://api.example.com/path', 'https://user:password@api.example.com', 'https://api.internal']) {
    assert.throws(() => resolveBackendConfig({ VITE_ATREUS_ENVIRONMENT: 'production', VITE_ATREUS_BACKEND_URL: url }))
  }
  assert.deepEqual(resolveBackendConfig({ VITE_ATREUS_ENVIRONMENT: 'production', VITE_ATREUS_BACKEND_URL: 'https://api.example.com/' }),
    { production: true, url: 'https://api.example.com' })
})
test('explicit Local AI choices route only to loopback; task overrides select the correct backend', () => {
  const config = { production: true, url: 'https://api.example.com' }
  const preferences = { default: { provider: 'gemini', model: 'test' },
    tasks: { video_analysis: { provider: 'ollama', model: 'local-test' } }, fallbackEnabled: true }
  assert.equal(backendForTask(config, preferences, 'video_analysis'), LOCAL_BACKEND_URL)
  assert.equal(backendForTask(config, preferences, 'article_analysis'), config.url)
})
test('production bind and PORT are environment-aware and invalid configuration fails without values', () => {
  assert.equal(parseRuntimeConfig({}).host, '127.0.0.1')
  assert.equal(parseRuntimeConfig(production).host, '0.0.0.0')
  assert.equal(parseRuntimeConfig({ NODE_ENV: 'production', PORT: '8080' }).schedulerEnabled, false)
  assert.equal(parseRuntimeConfig({ NODE_ENV: 'production', PORT: '8080' }).host, '0.0.0.0')
  assert.throws(() => parseRuntimeConfig({ NODE_ENV: 'production' }), /Missing PORT/)
  assert.equal(parseRuntimeConfig({ ...production, PORT: '8080' }).port, 8080)
  for (const PORT of ['0', '-1', '65536', 'abc']) assert.throws(() => parseRuntimeConfig({ PORT }))
  assert.throws(() => parseRuntimeConfig({ NODE_ENV: 'production', PORT: '8080', VITE_SUPABASE_URL: 'https://project.example.com' }), /together/)
  assert.throws(() => parseRuntimeConfig({ NODE_ENV: 'production', PORT: '8080', VITE_SUPABASE_ANON_KEY: 'public-placeholder' }), /together/)
  assert.throws(() => parseRuntimeConfig({ ...production, VITE_SUPABASE_ANON_KEY: 'sb_secret_placeholder' }), /public key/)
  assert.throws(() => parseRuntimeConfig({ ...production, ATREUS_OLLAMA_MODEL: 'local' }), /Ollama/)
  assert.throws(() => parseRuntimeConfig({ ...production, ATREUS_DEBUG: 'true' }), /ATREUS_DEBUG/)
  assert.throws(() => parseRuntimeConfig({ ...production, ATREUS_SCHEDULER_ENABLED: 'true' }), /SUPABASE_SERVICE_ROLE_KEY/)
})
test('production origins are exact extension origins with no wildcard or website access', () => {
  const id = 'a'.repeat(32)
  assert.equal(originAllowed(`chrome-extension://${id}`, id), true)
  for (const origin of [undefined, '*', 'https://api.example.com', `chrome-extension://${id}/`, `chrome-extension://${'b'.repeat(32)}`])
    assert.equal(originAllowed(origin, id), false)
})
test('cloud identity comes from verified Supabase getUser, never a client user ID', async () => {
  let calls = 0
  const client = { auth: { getUser: async (token) => {
    calls++; assert.equal(token, 'test-token'); return { data: { user: { id: 'verified-user' } }, error: null }
  } } }
  assert.equal(await verifyCloudUser(client, 'Bearer test-token'), 'verified-user')
  await assert.rejects(verifyCloudUser(client, undefined), (error) => error.status === 401)
  assert.equal(calls, 1)
  await assert.rejects(verifyCloudUser({ auth: { getUser: async () => { throw new Error('private path/secret') } } }, 'Bearer test-token'),
    (error) => error.status === 503 && !error.message.includes('secret'))
})
test('production limits isolate accounts, cap concurrency, reset windows, and release exactly once', () => {
  const limiter = new AccountLimiter()
  const first = limiter.acquire('user-a', 0), second = limiter.acquire('user-a', 0)
  assert.equal(limiter.acquire('user-a', 0), undefined)
  assert.ok(limiter.acquire('user-b', 0))
  first(); first(); second()
  for (let count = 0; count < 18; count++) limiter.acquire('user-a', 0)()
  assert.equal(limiter.acquire('user-a', 0), undefined)
  assert.ok(limiter.acquire('user-a', 60_001))
})
test('production errors and diagnostics contain only normalized public fields', () => {
  assert.equal(publicErrorMessage('network_error'), 'The AI service could not be reached. Try again shortly.')
  assert.ok(!publicErrorMessage('secret-key/path/stack').includes('secret'))
  const health = healthSummary('0.1.0', true, true, true)
  assert.deepEqual(Object.keys(health).sort(), ['database', 'memory', 'ok', 'scheduler', 'version'])
})
test('readiness probes only its no-data RPC, accepts a healthy response, and caches it', async () => {
  const originalFetch = globalThis.fetch
  let requests = 0
  globalThis.fetch = async (input, init) => {
    requests++
    assert.equal(String(input), 'https://project.example.com/rest/v1/rpc/aristotle_readiness')
    assert.equal(init.method, 'GET')
    assert.equal(init.redirect, 'error')
    assert.equal(new Headers(init.headers).get('apikey'), 'public-placeholder')
    assert.equal(new Headers(init.headers).has('authorization'), false)
    assert.equal(init.signal.aborted, false)
    return new Response('true', { status: 200, headers: { 'content-type': 'application/json' } })
  }
  try {
    const probe = createReadinessProbe('https://project.example.com', 'public-placeholder')
    assert.equal(await probe(), true)
    assert.equal(await probe(), true)
    assert.equal(requests, 1)
  } finally { globalThis.fetch = originalFetch }
})
test('readiness treats unreachable, denied, and malformed responses as unavailable', async () => {
  const originalFetch = globalThis.fetch
  try {
    for (const reply of [() => { throw new Error('unreachable') },
      () => new Response('{"code":"PGRST301"}', { status: 401 }),
      () => new Response('false', { status: 200 }),
      () => new Response('not-json', { status: 200 })]) {
      globalThis.fetch = reply
      assert.equal(await createReadinessProbe('https://project.example.com', 'public-placeholder')(), false)
    }
  } finally { globalThis.fetch = originalFetch }
})
test('readiness has a three-second timeout and never queries a user-owned table', async () => {
  const originalFetch = globalThis.fetch
  let requests = 0
  globalThis.fetch = (input, init) => {
    requests++
    assert.equal(String(input), 'https://project.example.com/rest/v1/rpc/aristotle_readiness')
    return new Promise((resolve, reject) => {
      init.signal.addEventListener('abort', () => reject(init.signal.reason), { once: true })
    })
  }
  try {
    const started = Date.now()
    const probe = createReadinessProbe('https://project.example.com', 'public-placeholder')
    assert.equal(await probe(), false)
    assert.ok(Date.now() - started >= 2_800 && Date.now() - started < 4_500)
    assert.equal(await probe(), false)
    assert.equal(requests, 1)
  } finally { globalThis.fetch = originalFetch }
  const sql = await readFile('supabase/migrations/20261004000007_readiness_probe.sql', 'utf8')
  assert.match(sql, /security invoker/)
  assert.match(sql, /select true/i)
  assert.match(sql, /grant execute on function public\.aristotle_readiness\(\) to anon/i)
  assert.doesNotMatch(sql, /tracked_products|security definer|grant .* on .*table/i)
})
test('scheduler lease rejects unauthorized execution and prevents concurrent jobs', async () => {
  let held = false, releaseRun, calls = 0
  const db = { rpc: async (name) => {
    if (name === 'claim_tracking_scheduler') { if (held) return { data: false }; held = true; return { data: true } }
    held = false; return {}
  } }
  const first = withSchedulerLease(db, () => { calls++; return new Promise((resolve) => { releaseRun = resolve }) })
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(await withSchedulerLease(db, async () => { calls++; return 2 }), 0)
  releaseRun(1)
  assert.equal(await first, 1)
  assert.equal(calls, 1)
  await assert.rejects(withSchedulerLease({ rpc: async () => ({ error: { message: 'private' } }) }, async () => { calls++; return 1 }), /lease unavailable/)
  assert.equal(calls, 1)
  await assert.rejects(withSchedulerLease(db, async () => { throw new Error('job failed') }), /job failed/)
  assert.equal(held, false)
})
test('scheduler migration permits only service role and preserves RLS; builds restrict private configuration', async () => {
  const migration = await readFile('supabase/migrations/20260930000006_scheduler_lease.sql', 'utf8')
  assert.match(migration, /enable row level security/)
  assert.match(migration, /revoke all on function public.claim_tracking_scheduler\(uuid\) from public, anon, authenticated/)
  assert.match(migration, /auth.role\(\) is distinct from 'service_role'/)
  const config = await readFile('vite.config.ts', 'utf8')
  assert.match(config, /sb_secret_/)
  assert.match(config, /role !== 'anon'/)
  assert.match(config, /sourcemap: false/)
  const client = await readFile('src/ai/backendTransport.ts', 'utf8')
  assert.match(client, /Authorization/)
  assert.ok(!client.includes('SERVICE_ROLE_KEY'))
  assert.match(client, /fallbackEnabled: false/)
})

async function loadTransport(environment) {
  const result = await build({ entryPoints: ['src/ai/backendTransport.ts'], bundle: true, write: false,
    platform: 'node', format: 'esm', logLevel: 'silent', define: { 'import.meta.env': JSON.stringify(environment) },
    plugins: [{ name: 'test-session', setup(builder) {
      builder.onResolve({ filter: /cloud\/client$/ }, () => ({ path: 'test-session', namespace: 'fixture' }))
      builder.onLoad({ filter: /.*/, namespace: 'fixture' }, () => ({
        contents: 'export const getCloudClient = () => globalThis.__cloudTestClient;', loader: 'js' }))
    } }] })
  return import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`)
}

test('production transport attaches only a verified-session token, fails closed signed out, and keeps explicit Local AI on loopback', async () => {
  const transport = await loadTransport({ VITE_ATREUS_ENVIRONMENT: 'production', VITE_ATREUS_BACKEND_URL: 'https://api.example.com' })
  const previous = { fetch: globalThis.fetch, chrome: globalThis.chrome, client: globalThis.__cloudTestClient }
  const calls = []
  let preferences = { default: { provider: 'gemini', model: 'test' }, fallbackEnabled: true }
  globalThis.chrome = { storage: { local: { get: async (key) => ({ [key]: preferences }) } } }
  globalThis.fetch = async (url, options) => { calls.push({ url, options }); return new Response('{}') }
  try {
    globalThis.__cloudTestClient = undefined
    assert.equal((await transport.backendFetch('/api/ask', { method: 'POST' })).status, 401)
    assert.equal(calls.length, 0)
    globalThis.__cloudTestClient = { auth: { getSession: async () => ({ data: { session: { access_token: 'session-placeholder' } } }) } }
    await transport.backendFetch('/api/ask', { method: 'POST' })
    assert.equal(calls[0].url, 'https://api.example.com/api/ask')
    assert.equal(calls[0].options.headers.get('Authorization'), 'Bearer session-placeholder')
    assert.equal(calls[0].options.redirect, 'error')
    preferences = { default: { provider: 'ollama', model: 'local-model' }, fallbackEnabled: true }
    await transport.backendFetch('/api/analyze-video', { method: 'POST' })
    assert.equal(calls[1].url, `${LOCAL_BACKEND_URL}/api/analyze-video`)
    assert.equal(calls[1].options.headers.get('Authorization'), null)
    assert.equal(JSON.parse(decodeURIComponent(calls[1].options.headers.get('X-Atreus-AI-Preference'))).fallbackEnabled, false)
    await transport.backendFetch('/api/compare-product', { method: 'POST' })
    assert.equal(calls[2].url, 'https://api.example.com/api/compare-product')
  } finally { globalThis.fetch = previous.fetch; globalThis.chrome = previous.chrome; globalThis.__cloudTestClient = previous.client }
})

test('database transport preserves redirect protection and propagates worker cancellation', async () => {
  const previous = globalThis.fetch
  const controller = new AbortController()
  let signal
  globalThis.fetch = async (_input, options) => { signal = options.signal; assert.equal(options.redirect, 'error'); return new Response('{}') }
  try {
    await withDatabaseSignal(controller.signal, () => databaseFetch('https://project.example.com'))
    assert.equal(signal.aborted, false)
    controller.abort()
    assert.equal(signal.aborted, true)
  } finally { globalThis.fetch = previous }
})
