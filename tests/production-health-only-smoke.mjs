import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve, sep } from 'node:path'

const fixture = await mkdtemp(join(tmpdir(), 'aristotle-health-only-smoke-'))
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
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) =>
    !/^(?:ATREUS_|VITE_|SUPABASE_|NODE_ENV|PORT$)|(?:API_KEY|SECRET|PASSWORD|TOKEN)/.test(name)))
  Object.assign(env, { NODE_ENV: 'production', PORT: String(port), ATREUS_EXTENSION_ID: 'a'.repeat(32),
    ATREUS_AI_PROVIDER: 'openai', ATREUS_AI_MODEL: 'smoke-placeholder-model',
    OPENAI_API_KEY: 'private-smoke-placeholder', ATREUS_DEBUG: 'false' })
  child = spawn(process.execPath, [join(fixture, 'server-dist/index.js')], { cwd: fixture, env,
    windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
  child.stdout.on('data', (chunk) => { output += chunk })
  child.stderr.on('data', (chunk) => { output += chunk })
  for (let attempt = 0; !output.includes('Aristotle AI server listening'); attempt++) {
    if (child.exitCode !== null || attempt > 100) throw new Error('Health-only production server failed to start.')
    await new Promise((done) => setTimeout(done, 50))
  }
  const base = `http://127.0.0.1:${port}` // Private listener behind the required HTTPS proxy.
  const confirmed = await fetch(`${base}/auth/confirmed`)
  assert.equal(confirmed.status, 200)
  assert.match(confirmed.headers.get('content-type'), /^text\/html; charset=utf-8$/i)
  assert.equal(confirmed.headers.get('cache-control'), 'no-store')
  assert.equal(confirmed.headers.get('x-content-type-options'), 'nosniff')
  assert.equal(confirmed.headers.get('referrer-policy'), 'no-referrer')
  assert.equal(confirmed.headers.get('content-security-policy'),
    "default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'")
  assert.equal(confirmed.headers.get('access-control-allow-origin'), null)
  const html = await confirmed.text()
  assert.match(html, /<title>Email confirmed<\/title>/)
  assert.match(html, /Your email has been confirmed\. You can close this tab and return to Aristotle\./)
  assert.doesNotMatch(html, /<script|<style|https?:\/\//i)
  const publicNavigation = await fetch(`${base}/auth/confirmed`, { headers: { Origin: 'https://example.com' } })
  assert.equal(publicNavigation.status, 200)
  assert.equal(publicNavigation.headers.get('access-control-allow-origin'), null)
  const health = await fetch(`${base}/health`)
  assert.equal(health.status, 200)
  const data = await health.json()
  assert.equal(data.ok, true)
  assert.equal(data.database, 'unavailable')
  assert.equal(data.memory, 'unavailable')
  assert.equal(data.scheduler, 'disabled')
  assert.ok(!JSON.stringify(data).includes('private-smoke-placeholder'))
  const readiness = await fetch(`${base}/readiness`)
  assert.equal(readiness.status, 503)
  const blocked = await fetch(`${base}/api/ask`, { method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json' }, body: '{}' })
  assert.equal(blocked.status, 503)
  assert.equal(blocked.headers.get('access-control-allow-origin'), origin)
  assert.equal(blocked.headers.get('access-control-expose-headers'), 'X-Request-ID')
  assert.match(blocked.headers.get('x-request-id'), /^[\da-f-]{36}$/i)
  assert.equal((await blocked.json()).error.code, 'backend_unavailable')
  const preflight = await fetch(`${base}/api/ask`, { method: 'OPTIONS', headers: { Origin: origin } })
  assert.equal(preflight.status, 204)
  assert.equal(preflight.headers.get('access-control-allow-origin'), origin)
  for (const untrusted of ['https://untrusted.example.com', 'chrome-extension://bad', 'null']) {
    const denied = await fetch(`${base}/api/ask`, { method: 'POST',
      headers: { Origin: untrusted, 'Content-Type': 'application/json' }, body: '{}' })
    assert.equal(denied.status, 403)
    assert.equal(denied.headers.get('access-control-allow-origin'), null)
  }
  assert.ok(!output.includes('private-smoke-placeholder'))
  console.log('Production health-only smoke passed: no Supabase startup, unavailable health/readiness, fail-closed API, exact CORS, request ID.')
} finally {
  if (child && child.exitCode === null) { const exited = once(child, 'exit'); child.kill(); await exited }
  assert.ok(resolve(fixture).startsWith(resolve(tmpdir()) + sep))
  await rm(fixture, { recursive: true, force: true })
}
