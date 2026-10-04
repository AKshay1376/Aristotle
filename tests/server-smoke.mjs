import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { request as httpRequest } from 'node:http'
import { tmpdir } from 'node:os'
import { dirname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const fixture = await mkdtemp(join(tmpdir(), 'atreus-server-smoke-'))
const serverDir = join(fixture, 'server-dist')
const origin = `chrome-extension://${'a'.repeat(32)}`
const placeholderKey = 'smoke-test-placeholder-no-real-key'
const portProbe = createServer()
portProbe.listen(0, '127.0.0.1')
await once(portProbe, 'listening')
const port = portProbe.address().port
const probeClosed = once(portProbe, 'close')
portProbe.close()
await probeClosed
const baseUrl = `http://127.0.0.1:${port}`

function runServer() {
  const env = { ...process.env }
  for (const name of ['ATREUS_EXTENSION_ID', 'ATREUS_AI_PROVIDER', 'ATREUS_AI_MODEL', 'OPENAI_API_KEY', 'GEMINI_API_KEY', 'SERPAPI_API_KEY', 'SUPABASE_SERVICE_ROLE_KEY',
    'ANTHROPIC_API_KEY', 'XAI_API_KEY', 'MISTRAL_API_KEY', 'GROQ_API_KEY', 'ATREUS_OPENAI_COMPATIBLE_API_KEY',
    'ATREUS_GEMINI_MODEL', 'ATREUS_OPENAI_MODEL', 'ATREUS_ANTHROPIC_MODEL', 'ATREUS_XAI_MODEL',
    'ATREUS_MISTRAL_MODEL', 'ATREUS_GROQ_MODEL', 'ATREUS_OPENAI_COMPATIBLE_MODEL',
    'ATREUS_OPENAI_COMPATIBLE_BASE_URL', 'ATREUS_OLLAMA_MODEL', 'ATREUS_OLLAMA_BASE_URL',
    'VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY', 'ATREUS_EMBEDDING_PROVIDER', 'ATREUS_EMBEDDING_MODEL']) {
    delete env[name]
  }
  env.NODE_ENV = 'development'
  env.PORT = String(port)
  env.ATREUS_SCHEDULER_ENABLED = 'false'
  env.ATREUS_DEBUG = 'false'
  const child = spawn(process.execPath, [join(serverDir, 'index.js')], {
    cwd: fixture,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  })
  let output = ''
  child.stdout.on('data', (chunk) => { output += chunk.toString() })
  child.stderr.on('data', (chunk) => { output += chunk.toString() })
  return { child, getOutput: () => output }
}

async function waitForServer(processInfo) {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    if (processInfo.getOutput().includes('Aristotle AI server listening')) return
    if (processInfo.child.exitCode !== null) throw new Error(processInfo.getOutput())
    await new Promise((done) => setTimeout(done, 50))
  }
  throw new Error(`Server did not start: ${processInfo.getOutput()}`)
}

async function stopServer(processInfo) {
  if (processInfo.child.exitCode !== null || processInfo.child.signalCode !== null) return
  const exited = once(processInfo.child, 'exit')
  processInfo.child.kill()
  await exited
}

try {
  await mkdir(serverDir)
  const bundle = await readFile(join(projectRoot, 'server-dist', 'index.js'), 'utf8')
  await writeFile(join(serverDir, 'index.js'), bundle)
  await writeFile(join(fixture, 'package.json'), '{"type":"module"}\n')

  const missing = runServer()
  await once(missing.child, 'exit')
  assert.equal(missing.child.exitCode, 1)
  for (const name of ['ATREUS_EXTENSION_ID', 'ATREUS_AI_PROVIDER', 'ATREUS_AI_MODEL']) {
    assert.match(missing.getOutput(), new RegExp(`Missing ${name}`))
  }

  await writeFile(join(fixture, '.env'), [
    `ATREUS_EXTENSION_ID=${'a'.repeat(32)}`,
    'ATREUS_AI_PROVIDER=openai',
    'ATREUS_AI_MODEL=smoke-test-model',
    `OPENAI_API_KEY=${placeholderKey}`,
    '',
  ].join('\n'))
  const running = runServer()
  try {
    await waitForServer(running)
    const health = await fetch(`${baseUrl}/health`)
    assert.equal(health.status, 200)
    const healthPayload = await health.json()
    assert.equal(healthPayload.ok, true)
    assert.equal(healthPayload.provider, 'openai')
    assert.equal(healthPayload.model, 'smoke-test-model')
    assert.equal(healthPayload.memory, 'unavailable')
    assert.equal(healthPayload.generationProviders.openai, 'configured')
    assert.equal(healthPayload.generationProviders.gemini, 'not_configured')
    assert.ok(!JSON.stringify(healthPayload).includes(placeholderKey))
    assert.equal(health.headers.get('access-control-allow-origin'), null)
    const wrongHealthOrigin = await fetch(`${baseUrl}/health`, { headers: { Origin: 'https://untrusted.example' } })
    assert.equal(wrongHealthOrigin.status, 403)

    for (const target of ['http://[', '//untrusted.example/health']) {
      const status = await new Promise((done, reject) => {
        const request = httpRequest({ hostname: '127.0.0.1', port, path: target }, (response) => {
          response.resume()
          response.on('end', () => done(response.statusCode))
        })
        request.on('error', reject)
        request.end()
      })
      assert.equal(status, 400)
      assert.equal((await fetch(`${baseUrl}/health`)).status, 200)
    }

    const allowed = await fetch(`${baseUrl}/api/analyze-video`, {
      method: 'OPTIONS', headers: { Origin: origin, 'Access-Control-Request-Method': 'POST' },
    })
    assert.equal(allowed.status, 204)
    assert.equal(allowed.headers.get('access-control-allow-origin'), origin)
    assert.match(allowed.headers.get('access-control-allow-headers'), /x-atreus-ai-preference/)

    const progressWithoutOrigin = await fetch(`${baseUrl}/api/analyze-video/progress?id=${'a'.repeat(36)}`)
    assert.equal(progressWithoutOrigin.status, 403)
    const unknownProgress = await fetch(`${baseUrl}/api/analyze-video/progress?id=${'a'.repeat(36)}`,
      { headers: { Origin: origin } })
    assert.equal(unknownProgress.status, 404)
    assert.equal(unknownProgress.headers.get('access-control-allow-origin'), origin)

    const rejected = await fetch(`${baseUrl}/api/analyze-video`, {
      method: 'POST', headers: { Origin: `chrome-extension://${'b'.repeat(32)}`, 'Content-Type': 'application/json' }, body: '{}',
    })
    assert.equal(rejected.status, 403)
    assert.equal(rejected.headers.get('access-control-allow-origin'), null)
    const deniedBeforePreferenceParsing = await fetch(`${baseUrl}/api/analyze-video`, {
      method: 'POST', headers: { Origin: `chrome-extension://${'b'.repeat(32)}`,
        'Content-Type': 'application/json', 'X-Atreus-AI-Preference': '%broken' }, body: '{}',
    })
    assert.equal(deniedBeforePreferenceParsing.status, 403)

    const invalidRequest = await fetch(`${baseUrl}/api/analyze-video`, {
      method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: '{}',
    })
    assert.equal(invalidRequest.status, 400)
    assert.equal(invalidRequest.headers.get('access-control-allow-origin'), origin)
    assert.equal((await invalidRequest.json()).error.code, 'malformed_response')
    const oversized = await fetch(`${baseUrl}/api/ask`, {
      method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' },
      body: JSON.stringify({ padding: 'x'.repeat(8_000_001) }),
    })
    assert.equal(oversized.status, 413)
    assert.equal((await oversized.json()).error.message, 'Request is too large.')
    const articlePreflight = await fetch(`${baseUrl}/api/analyze-article`, {
      method: 'OPTIONS', headers: { Origin: origin, 'Access-Control-Request-Method': 'POST' },
    })
    assert.equal(articlePreflight.status, 204)
    assert.equal(articlePreflight.headers.get('access-control-allow-origin'), origin)
    const invalidArticle = await fetch(`${baseUrl}/api/analyze-article`, {
      method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: '{}',
    })
    assert.equal(invalidArticle.status, 400)
    assert.equal((await invalidArticle.json()).error.code, 'malformed_response')
    const xPreflight = await fetch(`${baseUrl}/api/analyze-x`, {
      method: 'OPTIONS', headers: { Origin: origin, 'Access-Control-Request-Method': 'POST' },
    })
    assert.equal(xPreflight.status, 204)
    assert.equal(xPreflight.headers.get('access-control-allow-origin'), origin)
    const invalidX = await fetch(`${baseUrl}/api/analyze-x`, {
      method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: '{}',
    })
    assert.equal(invalidX.status, 400)
    assert.equal((await invalidX.json()).error.code, 'malformed_response')
    const productPreflight = await fetch(`${baseUrl}/api/analyze-product`, {
      method: 'OPTIONS', headers: { Origin: origin, 'Access-Control-Request-Method': 'POST' },
    })
    assert.equal(productPreflight.status, 204)
    const invalidProduct = await fetch(`${baseUrl}/api/analyze-product`, {
      method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: '{}',
    })
    assert.equal(invalidProduct.status, 400)
    assert.equal((await invalidProduct.json()).error.code, 'malformed_response')
    const comparePreflight = await fetch(`${baseUrl}/api/compare-product`, {
      method: 'OPTIONS', headers: { Origin: origin, 'Access-Control-Request-Method': 'POST' },
    })
    assert.equal(comparePreflight.status, 204)
    assert.equal(comparePreflight.headers.get('access-control-allow-origin'), origin)
    const invalidCompare = await fetch(`${baseUrl}/api/compare-product`, {
      method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: '{}',
    })
    assert.equal(invalidCompare.status, 400)
    assert.equal((await invalidCompare.json()).error.code, 'malformed_response')
    const unconfiguredCompare = await fetch(`${baseUrl}/api/compare-product`, {
      method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' },
      body: JSON.stringify({ sourceId: 'product:shop.example:sku-a', url: 'https://shop.example/p',
        normalizedUrl: 'https://shop.example/p', retailer: 'Shop', title: 'Test product', sku: 'SKU-A',
        features: [], specifications: [], variants: [], images: [], extractedAt: Date.now() }),
    })
    assert.equal(unconfiguredCompare.status, 503)
    assert.equal((await unconfiguredCompare.json()).error.code, 'provider_unavailable')
    const recommendPreflight = await fetch(`${baseUrl}/api/recommend-products`, {
      method: 'OPTIONS', headers: { Origin: origin, 'Access-Control-Request-Method': 'POST' },
    })
    assert.equal(recommendPreflight.status, 204)
    const invalidRecommend = await fetch(`${baseUrl}/api/recommend-products`, {
      method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: '{}',
    })
    assert.equal(invalidRecommend.status, 400)
    assert.equal((await invalidRecommend.json()).error.code, 'provider_request_invalid')
    const unconfiguredRecommend = await fetch(`${baseUrl}/api/recommend-products`, {
      method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' },
      body: JSON.stringify({ currentProduct: { sourceId: 'product:shop.example:sku-a', url: 'https://shop.example/p',
        normalizedUrl: 'https://shop.example/p', retailer: 'Shop', title: 'Apple iPhone 17 256GB smartphone',
        sku: 'SKU-A', category: 'Smartphone', price: { amount: 12999, currency: 'INR', display: '₹12,999' },
        features: [], specifications: [], variants: [], images: [], extractedAt: Date.now() }, intent: 'similar' }),
    })
    assert.equal(unconfiguredRecommend.status, 503)
    assert.equal((await unconfiguredRecommend.json()).error.code, 'provider_unavailable')
    const trackingPreflight = await fetch(`${baseUrl}/api/tracking/list`, {
      method: 'OPTIONS', headers: { Origin: origin, 'Access-Control-Request-Method': 'POST' },
    })
    assert.equal(trackingPreflight.status, 204)
    const trackingHeaders = { Origin: origin, 'Content-Type': 'application/json' }
    const trackedProduct = { sourceId: 'product:shop.example:sku-a', url: 'https://shop.example/p',
      normalizedUrl: 'https://shop.example/p', retailer: 'Shop', title: 'Apple iPhone 17 256GB Black',
      brand: 'Apple', model: 'iPhone 17', sku: 'SKU-A',
      price: { amount: 12999, currency: 'INR', display: '₹12,999' },
      selectedVariants: { storage: '256GB', color: 'Black' },
      features: [], specifications: [], variants: [], images: [], extractedAt: Date.now() }
    const createTracking = await fetch(`${baseUrl}/api/tracking/create`, {
      method: 'POST', headers: trackingHeaders,
      body: JSON.stringify({ document: trackedProduct, mode: 'same_retailer', rule: { type: 'history_only' } }),
    })
    assert.equal(createTracking.status, 200)
    const tracked = (await createTracking.json()).item
    assert.equal(tracked.snapshots.length, 1)
    const listTracking = await fetch(`${baseUrl}/api/tracking/list`, {
      method: 'POST', headers: trackingHeaders, body: '{}',
    })
    assert.equal((await listTracking.json()).items.length, 1)
    const dueTracking = await fetch(`${baseUrl}/api/tracking/due`, {
      method: 'POST', headers: trackingHeaders, body: '{}',
    })
    assert.equal(dueTracking.status, 202)
    assert.equal((await dueTracking.json()).ok, true)
    const checkTracking = await fetch(`${baseUrl}/api/tracking/check`, {
      method: 'POST', headers: trackingHeaders, body: JSON.stringify({ id: tracked.product.id }),
    })
    assert.equal(checkTracking.status, 200)
    assert.equal((await checkTracking.json()).item.product.lastCheckStatus, 'provider_error')
    const deniedTracking = await fetch(`${baseUrl}/api/tracking/list`, {
      method: 'POST', headers: { ...trackingHeaders, Origin: `chrome-extension://${'b'.repeat(32)}` }, body: '{}',
    })
    assert.equal(deniedTracking.status, 403)
    const removeTracking = await fetch(`${baseUrl}/api/tracking/delete`, {
      method: 'POST', headers: trackingHeaders, body: JSON.stringify({ id: tracked.product.id, deleteHistory: true }),
    })
    assert.equal(removeTracking.status, 200)
    const askPreflight = await fetch(`${baseUrl}/api/ask`, {
      method: 'OPTIONS', headers: { Origin: origin, 'Access-Control-Request-Method': 'POST' },
    })
    assert.equal(askPreflight.status, 204)
    assert.equal(askPreflight.headers.get('access-control-allow-origin'), origin)
    const invalidAsk = await fetch(`${baseUrl}/api/ask`, {
      method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: '{}',
    })
    assert.equal(invalidAsk.status, 400)
    assert.equal((await invalidAsk.json()).error.code, 'malformed_response')
    const applyPreflight = await fetch(`${baseUrl}/api/apply`, {
      method: 'OPTIONS', headers: { Origin: origin, 'Access-Control-Request-Method': 'POST' },
    })
    assert.equal(applyPreflight.status, 204)
    assert.equal(applyPreflight.headers.get('access-control-allow-origin'), origin)
    const invalidApply = await fetch(`${baseUrl}/api/apply`, {
      method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: '{}',
    })
    assert.equal(invalidApply.status, 400)
    assert.equal((await invalidApply.json()).error.code, 'malformed_response')
    const memoryPreflight = await fetch(`${baseUrl}/api/memory/search`, {
      method: 'OPTIONS', headers: { Origin: origin, 'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'authorization,content-type' },
    })
    assert.equal(memoryPreflight.status, 204)
    assert.match(memoryPreflight.headers.get('access-control-allow-headers'), /authorization/)
    const unavailableMemory = await fetch(`${baseUrl}/api/memory/search`, {
      method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: '{}',
    })
    assert.equal(unavailableMemory.status, 503)
    const deniedMemory = await fetch(`${baseUrl}/api/memory/search`, {
      method: 'POST', headers: { Origin: `chrome-extension://${'b'.repeat(32)}`, 'Content-Type': 'application/json' }, body: '{}',
    })
    assert.equal(deniedMemory.status, 403)
    const rejectedApply = await fetch(`${baseUrl}/api/apply`, {
      method: 'POST', headers: { Origin: `chrome-extension://${'b'.repeat(32)}`, 'Content-Type': 'application/json' }, body: '{}',
    })
    assert.equal(rejectedApply.status, 403)
    const sparseApply = await fetch(`${baseUrl}/api/apply`, {
      method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' },
      body: JSON.stringify({ projectId: 'smoke-project',
        source: { sourceId: 'page:example.com', type: 'webpage', title: 'Example', url: 'https://example.com' },
        sourceContent: 'Example source content.', project: { name: 'New project' }, relevantSavedInsights: [] }),
    })
    assert.equal(sparseApply.status, 200)
    assert.equal((await sparseApply.json()).ok, true)
    assert.ok(!running.getOutput().includes(placeholderKey))
    console.log('Server smoke test passed: startup validation, .env loading, health, CORS, and request validation.')
  } finally {
    await stopServer(running)
  }

  await writeFile(join(fixture, '.env'), [
    `ATREUS_EXTENSION_ID=${'a'.repeat(32)}`,
    'ATREUS_AI_PROVIDER=gemini',
    'ATREUS_AI_MODEL=gemini-3.5-flash-lite',
    'GEMINI_API_KEY=gemini-smoke-placeholder',
    'OPENAI_API_KEY=openai-smoke-placeholder',
    'ATREUS_OPENAI_MODEL=smoke-openai-model',
    'VITE_SUPABASE_URL=https://example.supabase.co',
    'VITE_SUPABASE_ANON_KEY=smoke-public-placeholder',
    'ATREUS_EMBEDDING_PROVIDER=gemini',
    'ATREUS_EMBEDDING_MODEL=gemini-embedding-2',
    '',
  ].join('\n'))
  const gemini = runServer()
  try {
    await waitForServer(gemini)
    const health = await fetch(`${baseUrl}/health`)
    assert.equal(health.status, 200)
    const healthPayload = await health.json()
    assert.equal(healthPayload.ok, true)
    assert.equal(healthPayload.provider, 'gemini')
    assert.equal(healthPayload.model, 'gemini-3.5-flash-lite')
    assert.equal(healthPayload.memory, 'configured')
    assert.equal(healthPayload.generationProviders.openai, 'configured')
    assert.ok(!JSON.stringify(healthPayload).includes('gemini-smoke-placeholder'))
    assert.ok(!JSON.stringify(healthPayload).includes('openai-smoke-placeholder'))
    const manual = await fetch(`${baseUrl}/health`, { headers: { Origin: origin,
      'X-Atreus-AI-Preference': encodeURIComponent(JSON.stringify({
        default: { provider: 'openai', model: 'smoke-openai-model' }, fallbackEnabled: false })) } })
    const manualHealth = await manual.json()
    assert.equal(manualHealth.provider, 'openai')
    assert.equal(manualHealth.model, 'smoke-openai-model')
    const taskPreference = encodeURIComponent(JSON.stringify({
      default: { provider: 'auto' }, tasks: { article_analysis: { provider: 'openai', model: 'smoke-openai-model' } },
      fallbackEnabled: true,
    }))
    const taskHealth = await fetch(`${baseUrl}/health?task=article_analysis`, { headers: { Origin: origin,
      'X-Atreus-AI-Preference': taskPreference } })
    assert.equal((await taskHealth.json()).model, 'smoke-openai-model')
    const unauthorizedMemory = await fetch(`${baseUrl}/api/memory/search`, {
      method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: 'pricing' }),
    })
    assert.equal(unauthorizedMemory.status, 401)
    assert.ok(!gemini.getOutput().includes('gemini-smoke-placeholder'))
    console.log('Gemini server smoke test passed: provider selection and key-free health response.')
  } finally {
    await stopServer(gemini)
  }
} finally {
  const resolvedFixture = resolve(fixture)
  assert.ok(resolvedFixture.startsWith(resolve(tmpdir()) + sep))
  await rm(resolvedFixture, { recursive: true, force: true })
}
