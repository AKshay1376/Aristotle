import assert from 'node:assert/strict'
import { test } from 'node:test'
import { build } from 'esbuild'

const bundle = await build({ stdin: { sourcefile: 'gateway-test-entry.ts', resolveDir: process.cwd(), contents: `
  export { AIGateway, parseRequestPreferences } from './server/ai/gateway.ts'
  export { ProviderError } from './server/providers/types.ts'
  export { configuredModels, validateProviderUrl } from './server/ai/registry.ts'
  export { ChatCompletionAdapter } from './server/ai/providers/chat.ts'
  export { AnthropicAdapter } from './server/ai/providers/anthropic.ts'
  export { OllamaAdapter } from './server/ai/providers/ollama.ts'
  export { rememberGenerationIdentity, generationIdentityFor } from './src/ai/generationIdentity.ts'
  export { validateAIPreferences } from './src/ai/providerPreferences.ts'
` }, bundle: true, write: false, format: 'esm', platform: 'node' })
const ai = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`)
const config = { extensionId: 'a'.repeat(32), provider: 'gemini', model: 'configured-gemini', apiKey: 'placeholder' }
const auto = { default: { provider: 'auto' }, fallbackEnabled: true }
const schema = { type: 'object', properties: { answer: { type: 'string' } }, required: ['answer'] }
const task = 'current_source_ask'
const model = (provider, id, contextWindow) => ({ id, provider, displayName: id,
  capabilities: ['text-generation', 'structured-output'], contextWindow, supportsStructuredOutput: true,
  supportsStreaming: false, enabled: true, costTier: 'unknown', speedTier: 'unknown' })
const adapter = (provider, id, generate, contextWindow) => ({ model: model(provider, id, contextWindow), generate })
const operation = (provider) => provider.generate('System', '{"question":"hello"}', new AbortController().signal,
  undefined, { name: 'answer', schema })

test('gateway routes Auto to configured primary and respects explicit model selection', async () => {
  const calls = []
  const gateway = new ai.AIGateway(config, {}, [
    adapter('gemini', 'configured-gemini', async () => { calls.push('gemini'); return { provider: 'gemini', model: 'configured-gemini', structured: { answer: 'G' }, latencyMs: 1 } }),
    adapter('anthropic', 'configured-claude', async () => { calls.push('anthropic'); return { provider: 'anthropic', model: 'configured-claude', structured: { answer: 'A' }, latencyMs: 1 } }),
  ])
  assert.deepEqual((await gateway.run(task, auto, operation)).value, { answer: 'G' })
  assert.deepEqual(calls, ['gemini'])
  const manual = { default: { provider: 'anthropic', model: 'configured-claude' }, fallbackEnabled: false }
  assert.deepEqual((await gateway.run(task, manual, operation)).value, { answer: 'A' })
  assert.equal(gateway.identity(task, manual), 'anthropic:configured-claude')
  await assert.rejects(gateway.run(task, { default: { provider: 'groq', model: 'not-configured' }, fallbackEnabled: false }, operation),
    (error) => error.code === 'model_unavailable')
})

test('capability filter and configured context window reject unsuitable models before a paid request', async () => {
  let calls = 0
  const unsuitable = { ...adapter('gemini', 'configured-gemini', async () => { calls++ }, 2_000),
    model: { ...model('gemini', 'configured-gemini', 2_000), capabilities: ['text-generation'] } }
  const suitable = adapter('ollama', 'local-test', async () => { calls++; return { structured: { answer: 'local' }, provider: 'ollama', model: 'local-test', latencyMs: 1 } }, 2_000)
  const gateway = new ai.AIGateway(config, {}, [unsuitable, suitable])
  await assert.rejects(gateway.run(task, auto, operation), (error) => error.code === 'context_limit')
  assert.equal(calls, 0)
})

test('fallback runs only for a retryable pre-generation failure and stops after success', async () => {
  let primary = 0, secondary = 0
  const gateway = new ai.AIGateway(config, {}, [
    adapter('gemini', 'configured-gemini', async () => { primary++; throw new ai.ProviderError('rate_limited', 'quota') }),
    adapter('openai', 'configured-openai', async () => { secondary++; return { provider: 'openai', model: 'configured-openai', structured: { answer: 'fallback' }, latencyMs: 1 } }),
  ])
  const result = await gateway.run(task, auto, operation)
  assert.equal(result.provider, 'openai')
  assert.equal(result.value.answer, 'fallback')
  assert.equal(primary, 1); assert.equal(secondary, 1)
  assert.equal(gateway.identity(task, auto), 'openai:configured-openai')
  const noFallback = { default: { provider: 'gemini', model: 'configured-gemini' }, fallbackEnabled: false }
  await assert.rejects(gateway.run(task, noFallback, operation), (error) => error.code === 'rate_limited')
  assert.equal(secondary, 1)
})

test('manual selection uses a compatible fallback during its cooling period and task overrides stay separate', async () => {
  let primaryCalls = 0
  const gateway = new ai.AIGateway(config, {}, [
    adapter('gemini', 'configured-gemini', async () => {
      primaryCalls++
      throw new ai.ProviderError('rate_limited', 'quota')
    }),
    adapter('openai', 'configured-openai', async () => ({ provider: 'openai', model: 'configured-openai',
      structured: { answer: 'fallback' }, latencyMs: 1 })),
  ])
  const manual = { default: { provider: 'gemini', model: 'configured-gemini' },
    tasks: { article_analysis: { provider: 'openai', model: 'configured-openai' } }, fallbackEnabled: true }
  assert.equal(gateway.identity('article_analysis', manual), 'openai:configured-openai')
  assert.equal(gateway.identity(task, manual), 'gemini:configured-gemini')
  assert.equal((await gateway.run(task, manual, operation)).provider, 'openai')
  assert.equal(gateway.identity(task, manual), 'openai:configured-openai')
  assert.equal((await gateway.run(task, manual, operation)).provider, 'openai')
  assert.equal(primaryCalls, 1)
})

test('malformed, auth, timeout, and ambiguous network failures do not trigger fallback', async () => {
  for (const code of ['malformed_response', 'invalid_api_key', 'request_timeout', 'network_error']) {
    let secondary = 0
    const gateway = new ai.AIGateway(config, {}, [
      adapter('gemini', 'configured-gemini', async () => { throw new ai.ProviderError(code, code) }),
      adapter('openai', 'configured-openai', async () => { secondary++; return { structured: {}, latencyMs: 1 } }),
    ])
    await assert.rejects(gateway.run(task, auto, operation), (error) => error.code === code)
    assert.equal(secondary, 0)
  }
})

test('fallback exhaustion returns the final provider error; a post-generation failure never retries elsewhere', async () => {
  const exhausted = new ai.AIGateway(config, {}, [
    adapter('gemini', 'configured-gemini', async () => { throw new ai.ProviderError('rate_limited', 'first') }),
    adapter('openai', 'configured-openai', async () => { throw new ai.ProviderError('provider_unavailable', 'second') }),
  ])
  await assert.rejects(exhausted.run(task, auto, operation), /second/)
  let secondCalls = 0
  const generated = new ai.AIGateway(config, {}, [
    adapter('gemini', 'configured-gemini', async () => ({ structured: { answer: 'done' }, latencyMs: 1 })),
    adapter('openai', 'configured-openai', async () => { secondCalls++; return { structured: {}, latencyMs: 1 } }),
  ])
  await assert.rejects(generated.run(task, auto, async (provider) => {
    await operation(provider)
    throw new ai.ProviderError('rate_limited', 'downstream failed')
  }), /downstream failed/)
  assert.equal(secondCalls, 0)
})

test('configured registry uses only model IDs from environment and protects endpoint URLs', () => {
  const models = ai.configuredModels(config, { GEMINI_API_KEY: 'placeholder', OPENAI_API_KEY: 'other',
    ATREUS_OPENAI_MODEL: 'user-selected-openai', ATREUS_OLLAMA_MODEL: 'installed-local',
    ATREUS_OLLAMA_BASE_URL: 'http://127.0.0.1:11434', ATREUS_OLLAMA_CONTEXT_TOKENS: '8192' })
  assert.deepEqual(models.map((item) => item.model.id), ['configured-gemini', 'user-selected-openai', 'installed-local'])
  assert.equal(models[2].model.contextWindow, 8192)
  assert.throws(() => ai.validateProviderUrl('http://example.com/v1'))
  assert.throws(() => ai.validateProviderUrl('http://127.0.0.1:11434/v1', true))
  assert.equal(ai.validateProviderUrl('https://api.example.com/v1'), 'https://api.example.com/v1')
  assert.equal(ai.parseRequestPreferences(encodeURIComponent(JSON.stringify(auto))).default.provider, 'auto')
  assert.throws(() => ai.parseRequestPreferences('%broken'), /invalid/)
})

test('actual generation identity stays with the result and is distinct from the primary cache key', () => {
  const result = ai.rememberGenerationIdentity({ answer: 'fallback' }, { provider: 'openai', model: 'configured-openai' })
  assert.equal(ai.generationIdentityFor(result, 'gemini:configured-gemini'), 'openai:configured-openai')
})

test('browser preference validation retains model choices but strips unexpected secret fields', () => {
  const cleaned = ai.validateAIPreferences({ default: { provider: 'openai', model: 'configured-openai',
    apiKey: 'must-not-be-saved' }, fallbackEnabled: true, apiKey: 'must-not-be-saved' })
  assert.deepEqual(cleaned, { default: { provider: 'openai', model: 'configured-openai' }, fallbackEnabled: true })
  assert.ok(!JSON.stringify(cleaned).includes('must-not-be-saved'))
})

const normalized = { task, system: 'System rules', messages: [{ role: 'user', content: 'Source text' }],
  schema, outputName: 'answer', signal: new AbortController().signal }
async function withFetch(mock, run) {
  const previous = globalThis.fetch
  globalThis.fetch = mock
  try { await run() } finally { globalThis.fetch = previous }
}

test('Gemini continues through the gateway with its existing structured Interactions request', async () => {
  await withFetch(async (url, options) => {
    assert.equal(url, 'https://generativelanguage.googleapis.com/v1beta/interactions')
    assert.equal(JSON.parse(options.body).model, 'configured-gemini')
    assert.equal(options.headers['x-goog-api-key'], 'placeholder')
    assert.equal(options.redirect, 'error')
    return new Response(JSON.stringify({ status: 'completed', steps: [
      { type: 'model_output', content: [{ type: 'text', text: '{"answer":"gemini"}' }] }] }), { status: 200 })
  }, async () => {
    const gateway = new ai.AIGateway(config, { GEMINI_API_KEY: 'placeholder' })
    const result = await gateway.run(task, auto, (provider) => provider.generate('System rules', 'Source text',
      normalized.signal, undefined, { name: 'answer', schema }))
    assert.equal(result.value.answer, 'gemini')
    assert.equal(result.provider, 'gemini')
  })
})

test('OpenAI continues through the gateway with Responses JSON schema output', async () => {
  await withFetch(async (url, options) => {
    assert.equal(url, 'https://api.openai.com/v1/responses')
    assert.equal(options.headers.Authorization, 'Bearer placeholder')
    assert.equal(options.redirect, 'error')
    const body = JSON.parse(options.body)
    assert.equal(body.model, 'configured-openai')
    assert.equal(body.text.format.type, 'json_schema')
    assert.deepEqual(body.text.format.schema, schema)
    return new Response(JSON.stringify({ status: 'completed', output: [{ content: [
      { type: 'output_text', text: '{"answer":"openai"}' }] }] }), { status: 200 })
  }, async () => {
    const gateway = new ai.AIGateway({ ...config, provider: 'openai', model: 'configured-openai' },
      { OPENAI_API_KEY: 'placeholder' })
    const result = await gateway.run(task, auto, operation)
    assert.equal(result.value.answer, 'openai')
    assert.equal(result.provider, 'openai')
  })
})

test('Anthropic adapter maps system, schema, usage, and authentication', async () => {
  const provider = new ai.AnthropicAdapter(model('anthropic', 'configured-claude'), 'placeholder')
  await withFetch(async (url, options) => {
    assert.equal(url, 'https://api.anthropic.com/v1/messages')
    assert.equal(options.headers['x-api-key'], 'placeholder')
    assert.equal(options.redirect, 'error')
    const body = JSON.parse(options.body)
    assert.equal(body.system, 'System rules')
    assert.deepEqual(body.output_config.format.schema, schema)
    return new Response(JSON.stringify({ content: [{ type: 'text', text: '{"answer":"claude"}' }],
      usage: { input_tokens: 8, output_tokens: 3 }, stop_reason: 'end_turn' }), { status: 200 })
  }, async () => {
    const result = await provider.generate(normalized)
    assert.deepEqual(result.structured, { answer: 'claude' })
    assert.equal(result.usage.totalTokens, 11)
  })
  await withFetch(async () => new Response(JSON.stringify({ error: { type: 'authentication_error' } }), { status: 401 }),
    async () => assert.rejects(provider.generate(normalized), (error) => error.code === 'invalid_api_key'))
})

test('xAI, Mistral, Groq, and compatible adapters normalize requests and responses', async () => {
  for (const [providerId, endpoint] of [
    ['xai', 'https://api.x.ai/v1/chat/completions'],
    ['mistral', 'https://api.mistral.ai/v1/chat/completions'],
    ['groq', 'https://api.groq.com/openai/v1/chat/completions'],
    ['openai_compatible', 'https://compatible.example/v1/chat/completions'],
  ]) {
    const transport = (url, headers, body, signal) => fetch(url,
      { method: 'POST', headers, body, signal, redirect: 'error' })
    const provider = new ai.ChatCompletionAdapter(model(providerId, 'configured-model'), endpoint, 'placeholder', transport)
    await withFetch(async (url, options) => {
      assert.equal(url, endpoint)
      assert.equal(options.headers.Authorization, 'Bearer placeholder')
      assert.equal(options.redirect, 'error')
      const body = JSON.parse(options.body)
      assert.equal(body.model, 'configured-model')
      assert.equal(body.messages[1].content, 'Source text')
      if (providerId === 'mistral') assert.deepEqual(body.response_format.json_schema.schema, schema)
      else assert.match(body.messages[0].content, /Return only a JSON object/)
      return new Response(JSON.stringify({ choices: [{ message: { content: '{"answer":"ok"}' }, finish_reason: 'stop' }],
        usage: { prompt_tokens: 3, completion_tokens: 2, total_tokens: 5 } }), { status: 200 })
    }, async () => {
      const result = await provider.generate(normalized)
      assert.deepEqual(result.structured, { answer: 'ok' })
      assert.equal(result.provider, providerId)
      assert.equal(result.usage.totalTokens, 5)
    })
  }
})

test('Ollama uses its local structured endpoint and reports offline service cleanly', async () => {
  const provider = new ai.OllamaAdapter(model('ollama', 'installed-local'), 'http://127.0.0.1:11434')
  await withFetch(async (url, options) => {
    assert.equal(url, 'http://127.0.0.1:11434/api/chat')
    const body = JSON.parse(options.body)
    assert.equal(body.stream, false)
    assert.deepEqual(body.format, schema)
    return new Response(JSON.stringify({ message: { content: '{"answer":"local"}' }, done: true,
      prompt_eval_count: 9, eval_count: 4 }), { status: 200 })
  }, async () => {
    const result = await provider.generate(normalized)
    assert.deepEqual(result.structured, { answer: 'local' })
    assert.equal(result.usage.inputTokens, 9)
  })
  await withFetch(async () => { throw new TypeError('fetch failed') },
    async () => assert.rejects(provider.generate(normalized), (error) => error.code === 'network_error'))
})

test('provider HTTP and response errors map to stable gateway categories', async () => {
  const provider = new ai.ChatCompletionAdapter(model('xai', 'configured-model'),
    'https://api.x.ai/v1/chat/completions', 'placeholder')
  for (const [status, expected] of [[429, 'rate_limited'], [413, 'context_limit'], [404, 'model_unavailable'], [503, 'provider_unavailable']]) {
    await withFetch(async () => new Response(JSON.stringify({ error: { code: 'failure' } }), { status }),
      async () => assert.rejects(provider.generate(normalized), (error) => error.code === expected))
  }
  await withFetch(async () => new Response(JSON.stringify({ choices: [{ message: { content: 'not JSON' } }] }), { status: 200 }),
    async () => assert.rejects(provider.generate(normalized), (error) => error.code === 'malformed_response'))
})
