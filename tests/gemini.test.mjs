import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import ts from 'typescript'

function asModule(source) {
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  })
  return `data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`
}

const schemaSource = await readFile(new URL('../server/schema.ts', import.meta.url), 'utf8')
const typesSource = await readFile(new URL('../server/providers/types.ts', import.meta.url), 'utf8')
const debugSource = await readFile(new URL('../server/debug.ts', import.meta.url), 'utf8')
const geminiSource = await readFile(new URL('../server/providers/gemini.ts', import.meta.url), 'utf8')
const schemaUrl = asModule(schemaSource)
const typesUrl = asModule(typesSource)
const debugUrl = asModule(debugSource)
const { videoAnalysisSchema } = await import(schemaUrl)
const { GeminiProvider, getRetryDelayMs } = await import(asModule(
  geminiSource.replace("from '../schema'", `from '${schemaUrl}'`)
    .replace("from '../debug'", `from '${debugUrl}'`)
    .replace("from './types'", `from '${typesUrl}'`),
))

const analysis = {
  tldr: 'Summary', keyIdeas: [], frameworks: [], claims: [], actionItems: [], highlights: [],
}
const provider = new GeminiProvider('test-placeholder', 'gemini-3.5-flash-lite')

async function withFetch(mock, run) {
  const previous = globalThis.fetch
  globalThis.fetch = mock
  try { await run() } finally { globalThis.fetch = previous }
}

test('Gemini sends the existing schema and parses the current Interactions steps response', async () => {
  await withFetch(async (url, options) => {
    assert.equal(url, 'https://generativelanguage.googleapis.com/v1beta/interactions')
    assert.equal(options.headers['x-goog-api-key'], 'test-placeholder')
    assert.ok(!String(url).includes('test-placeholder'))
    const body = JSON.parse(options.body)
    assert.equal(body.model, 'gemini-3.5-flash-lite')
    assert.equal(body.system_instruction, 'system')
    assert.equal(body.input, 'input')
    assert.equal(body.store, false)
    assert.deepEqual(body.generation_config, { thinking_level: 'low', max_output_tokens: 8_192 })
    assert.deepEqual(body.response_format, {
      type: 'text', mime_type: 'application/json', schema: videoAnalysisSchema,
    })
    return new Response(JSON.stringify({
      status: 'completed',
      steps: [{ type: 'model_output', content: [{ type: 'text', text: JSON.stringify(analysis) }] }],
    }), { status: 200 })
  }, async () => {
    assert.deepEqual(await provider.generate('system', 'input', new AbortController().signal), analysis)
  })
})

test('Gemini 3.1 Flash-Lite remains selectable as a fallback model', async () => {
  const fallback = new GeminiProvider('test-placeholder', 'gemini-3.1-flash-lite')
  await withFetch(async (_url, options) => {
    assert.equal(JSON.parse(options.body).model, 'gemini-3.1-flash-lite')
    return new Response(JSON.stringify({
      status: 'completed',
      steps: [{ type: 'model_output', content: [{ type: 'text', text: JSON.stringify(analysis) }] }],
    }), { status: 200 })
  }, async () => {
    assert.deepEqual(await fallback.generate('system', 'input', new AbortController().signal), analysis)
  })
})

test('Gemini maps key, quota, model, malformed output, and network errors', async () => {
  const cases = [
    [401, { error: { code: 'authentication' } }, 'invalid_api_key'],
    [429, { error: { code: 'quota_exceeded' } }, 'rate_limited'],
    [404, { error: { code: 'model_not_found' } }, 'model_unavailable'],
    [400, { error: { code: 'invalid_request', message: 'Invalid structured output schema' } }, 'provider_request_invalid'],
    [404, { error: { code: 'not_found', message: 'Endpoint missing' } }, 'provider_request_invalid'],
    [200, { status: 'completed', steps: [{ type: 'model_output', content: [{ type: 'text', text: '{bad' }] }] }, 'malformed_response'],
  ]
  for (const [status, body, code] of cases) {
    await withFetch(async () => new Response(JSON.stringify(body), { status }), async () => {
      await assert.rejects(provider.generate('system', 'input', new AbortController().signal), (error) => error.code === code)
    })
  }
  await withFetch(async () => { throw new TypeError('fetch failed', { cause: Object.assign(new Error('connection reset'), { code: 'ECONNRESET' }) }) }, async () => {
    await assert.rejects(provider.generate('system', 'input', new AbortController().signal), (error) =>
      error.code === 'network_error' && error.message.includes('ECONNRESET'))
  })
})

test('Gemini debug logs HTTP status and error reason without the API key', async () => {
  const previousDebug = process.env.ATREUS_DEBUG
  const previousConsole = console.debug
  const lines = []
  process.env.ATREUS_DEBUG = 'true'
  console.debug = (...args) => { lines.push(args.join(' ')) }
  try {
    await withFetch(async () => new Response(JSON.stringify({
      error: { code: 'invalid_request', message: 'Rejected test-placeholder in response_format' },
    }), { status: 400 }), async () => {
      await assert.rejects(provider.generate('system', 'input', new AbortController().signal),
        (error) => error.code === 'provider_request_invalid')
    })
    assert.ok(lines.some((line) => line.includes('request_started')))
    assert.ok(lines.some((line) => line.includes('http_status=400')))
    assert.ok(lines.some((line) => line.includes('code=invalid_request')))
    assert.ok(lines.some((line) => line.includes('[redacted]')))
    assert.ok(lines.every((line) => !line.includes('test-placeholder')))
  } finally {
    console.debug = previousConsole
    if (previousDebug === undefined) delete process.env.ATREUS_DEBUG
    else process.env.ATREUS_DEBUG = previousDebug
  }
})

test('Gemini uses Retry-After, then succeeds with a bounded second request', async () => {
  let requests = 0
  let reported = 0
  await withFetch(async () => {
    requests++
    if (requests === 1) return new Response(JSON.stringify({ error: { code: 'rate_limit_exceeded' } }), {
      status: 429, headers: { 'Retry-After': '0' },
    })
    return new Response(JSON.stringify({
      status: 'completed',
      steps: [{ type: 'model_output', content: [{ type: 'text', text: JSON.stringify(analysis) }] }],
    }), { status: 200 })
  }, async () => {
    assert.deepEqual(await provider.generate('system', 'input', new AbortController().signal, () => { reported++ }), analysis)
  })
  assert.equal(requests, 2)
  assert.equal(reported, 2)
})

test('Gemini stops after three 429 retries and does not retry exhausted daily quota', async () => {
  let requests = 0
  await withFetch(async () => {
    requests++
    return new Response(JSON.stringify({ error: { code: 'rate_limit_exceeded' } }), {
      status: 429, headers: { 'Retry-After': '0' },
    })
  }, async () => {
    await assert.rejects(provider.generate('system', 'input', new AbortController().signal), (error) => error.code === 'rate_limited')
  })
  assert.equal(requests, 4)
  requests = 0
  await withFetch(async () => {
    requests++
    return new Response(JSON.stringify({ error: { code: 'quota_exceeded' } }), { status: 429 })
  }, async () => {
    await assert.rejects(provider.generate('system', 'input', new AbortController().signal), (error) => error.code === 'rate_limited')
  })
  assert.equal(requests, 1)
})

test('Gemini parses Retry-After dates and RetryInfo without retrying too early', () => {
  const now = Date.parse('2026-09-28T00:00:00Z')
  const date = new Date(now + 12_000).toUTCString()
  assert.deepEqual(getRetryDelayMs(0, new Response('', { status: 429, headers: { 'Retry-After': date } }), undefined, now), {
    delayMs: 12_000, source: 'retry-after',
  })
  assert.deepEqual(getRetryDelayMs(0, new Response('', { status: 429 }), {
    error: { details: [{ retryDelay: '2.5s' }] },
  }, now), { delayMs: 2_500, source: 'retry-info' })
  assert.deepEqual(getRetryDelayMs(2, new Response('', { status: 429 }), undefined, now, 0), {
    delayMs: 20_000, source: 'backoff',
  })
})

test('Gemini cancels a pending retry when analysis is aborted', async () => {
  const controller = new AbortController()
  let requests = 0
  await withFetch(async () => {
    requests++
    return new Response(JSON.stringify({ error: { code: 'rate_limit_exceeded' } }), {
      status: 429, headers: { 'Retry-After': '30' },
    })
  }, async () => {
    const pending = provider.generate('system', 'input', controller.signal)
    setTimeout(() => controller.abort(), 10)
    await assert.rejects(pending, (error) => error.code === 'request_timeout')
  })
  assert.equal(requests, 1)
})
