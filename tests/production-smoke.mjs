import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve, sep } from 'node:path'
import { pathToFileURL } from 'node:url'

const fixture = await mkdtemp(join(tmpdir(), 'aristotle-production-smoke-'))
const probe = createServer()
probe.listen(0, '127.0.0.1'); await once(probe, 'listening')
const port = probe.address().port
const closed = once(probe, 'close'); probe.close(); await closed
const origin = `chrome-extension://${'a'.repeat(32)}`
let child
let output = ''
try {
  await mkdir(join(fixture, 'server-dist'))
  await writeFile(join(fixture, 'server-dist/index.js'), await readFile('server-dist/index.js'))
  await writeFile(join(fixture, 'package.json'), '{"type":"module"}')
  // Production must ignore a local env file, even if it contains unusable configuration.
  await writeFile(join(fixture, '.env'), 'ATREUS_AI_PROVIDER=invalid-local-file\n')
  // Test-only transport fixture: exercise verified-account gates without real accounts or credentials.
  await writeFile(join(fixture, 'mock-auth.mjs'), `
    const realFetch = globalThis.fetch;
    globalThis.fetch = async (input, options) => {
      const url = input instanceof URL ? input.href : typeof input === 'string' ? input : input.url;
      if (url === 'https://project.example.com/rest/v1/rpc/aristotle_readiness') {
        const headers = new Headers(options?.headers ?? input.headers);
        if (headers.get('apikey') !== 'public-smoke-placeholder') throw new Error('Readiness requires the public key.');
        return new Response('true', { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      if (url.startsWith('https://project.example.com/rest/v1/')) throw new Error('Unexpected database route.');
      if (url === 'https://project.example.com/auth/v1/user') {
        const headers = new Headers(options?.headers ?? input.headers);
        const valid = headers.get('Authorization') === 'Bearer verified-smoke-session';
        return new Response(JSON.stringify(valid ? { id: '00000000-0000-0000-0000-000000000001',
          aud: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' }
          : { message: 'Invalid JWT', code: 'bad_jwt' }), { status: valid ? 200 : 401,
          headers: { 'Content-Type': 'application/json' } });
      }
      return realFetch(input, options);
    };
  `)
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) =>
    !/^(?:ATREUS_|VITE_|SUPABASE_|NODE_ENV|PORT$)|(?:API_KEY|SECRET|PASSWORD|TOKEN)/.test(name)))
  Object.assign(env, { NODE_ENV: 'production', PORT: String(port), ATREUS_EXTENSION_ID: 'a'.repeat(32),
    ATREUS_AI_PROVIDER: 'openai', ATREUS_AI_MODEL: 'smoke-placeholder-model', OPENAI_API_KEY: 'private-smoke-placeholder',
    VITE_SUPABASE_URL: 'https://project.example.com', VITE_SUPABASE_ANON_KEY: 'public-smoke-placeholder',
    ATREUS_SCHEDULER_ENABLED: 'false', ATREUS_DEBUG: 'false' })
  child = spawn(process.execPath, ['--import', pathToFileURL(join(fixture, 'mock-auth.mjs')).href, join(fixture, 'server-dist/index.js')], { cwd: fixture, env,
    windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
  child.stdout.on('data', (chunk) => { output += chunk })
  child.stderr.on('data', (chunk) => { output += chunk })
  for (let attempt = 0; !output.includes('Aristotle AI server listening'); attempt++) {
    if (child.exitCode !== null || attempt > 100) throw new Error('Production smoke server failed to start.')
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
  const base = `http://127.0.0.1:${port}` // Tests the HTTP listener behind the required HTTPS proxy.
  const health = await fetch(`${base}/health`)
  assert.equal(health.status, 200)
  const data = await health.json()
  assert.equal(data.version, JSON.parse(await readFile('package.json', 'utf8')).version)
  assert.equal(data.scheduler, 'disabled')
  assert.ok(!JSON.stringify(data).includes('private-smoke-placeholder'))
  assert.ok(!JSON.stringify(data).includes('project.example.com'))
  const readiness = await fetch(`${base}/readiness`)
  assert.equal(readiness.status, 200) // The test transport simulates a healthy, no-data PostgREST RPC.
  const ready = await readiness.json()
  assert.equal(ready.database, 'available')
  assert.ok(!JSON.stringify(ready).includes('project.example.com'))
  for (const path of ['/api/ask', '/api/tracking/due', '/api/memory/ask', '/api/analyze-video/progress?id=bad']) {
    const isGet = path.includes('progress')
    const response = await fetch(`${base}${path}`, { method: isGet ? 'GET' : 'POST',
      headers: { Origin: origin, 'Content-Type': 'application/json' }, ...(isGet ? {} : { body: '{}' }) })
    assert.equal(response.status, 401)
    assert.equal(response.headers.get('access-control-allow-origin'), origin)
    assert.equal(response.headers.get('access-control-expose-headers'), 'X-Request-ID')
    const payload = await response.json()
    assert.equal(payload.error.code, 'invalid_api_key')
    assert.ok(!JSON.stringify(payload).includes('private-smoke-placeholder'))
  }
  const forbidden = await fetch(`${base}/api/ask`, { method: 'POST', body: '{}' })
  assert.equal(forbidden.status, 403)
  const preflight = await fetch(`${base}/api/ask`, { method: 'OPTIONS', headers: { Origin: origin } })
  assert.equal(preflight.status, 204)
  assert.equal(preflight.headers.get('access-control-allow-origin'), origin)
  const wrong = await fetch(`${base}/health`, { headers: { Origin: 'https://untrusted.example.com' } })
  assert.equal(wrong.status, 403)
  const invalidSession = await fetch(`${base}/api/ask`, { method: 'POST',
    headers: { Origin: origin, Authorization: 'Bearer invalid-smoke-session', 'Content-Type': 'application/json' }, body: '{}' })
  assert.equal(invalidSession.status, 401)
  for (let attempt = 0; attempt < 21; attempt++) {
    const response = await fetch(`${base}/api/ask`, { method: 'POST',
      headers: { Origin: origin, Authorization: 'Bearer verified-smoke-session', 'Content-Type': 'application/json' }, body: '{}' })
    assert.equal(response.status, attempt < 20 ? 400 : 429)
    if (attempt === 20) assert.equal(response.headers.get('retry-after'), '60')
  }
  const progress = await fetch(`${base}/api/analyze-video/progress?id=00000000-0000-0000-0000-000000000001`,
    { headers: { Origin: origin, Authorization: 'Bearer verified-smoke-session' } })
  assert.equal(progress.status, 404) // Advisory polling does not consume the AI budget.
  await new Promise((resolve) => setTimeout(resolve, 50))
  assert.match(output, /"event":"request_completed"/)
  assert.match(output, /"requestId":/)
  assert.match(output, /"errorCategory":"invalid_api_key"/)
  assert.ok(!output.includes('private-smoke-placeholder'))
  console.log('Production smoke passed: injected environment, PORT, origin/auth gates, health/readiness redaction, structured logs.')
} finally {
  if (child && child.exitCode === null) { const exited = once(child, 'exit'); child.kill(); await exited }
  assert.ok(resolve(fixture).startsWith(resolve(tmpdir()) + sep))
  await rm(fixture, { recursive: true, force: true })
}
