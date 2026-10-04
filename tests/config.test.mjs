import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import ts from 'typescript'

const source = await readFile(new URL('../server/config.ts', import.meta.url), 'utf8')
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
})
const { ConfigurationError, parseServerConfig } = await import(
  `data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`
)

test('server configuration reports each missing setting without values', () => {
  assert.throws(() => parseServerConfig({}), (error) => {
    assert.ok(error instanceof ConfigurationError)
    assert.deepEqual(error.messages, [
      'Missing ATREUS_EXTENSION_ID',
      'Missing ATREUS_AI_PROVIDER',
      'Missing ATREUS_AI_MODEL',
    ])
    return true
  })
})

test('server configuration accepts only the supported provider and valid extension ID', () => {
  const env = {
    ATREUS_EXTENSION_ID: 'a'.repeat(32),
    ATREUS_AI_PROVIDER: 'openai',
    ATREUS_AI_MODEL: 'test-model',
    OPENAI_API_KEY: 'test-placeholder',
  }
  assert.deepEqual(parseServerConfig(env), {
    extensionId: env.ATREUS_EXTENSION_ID,
    provider: 'openai',
    model: 'test-model',
    apiKey: 'test-placeholder',
  })
  assert.throws(() => parseServerConfig({ ...env, ATREUS_EXTENSION_ID: 'bad' }), /Invalid ATREUS_EXTENSION_ID/)
  assert.throws(() => parseServerConfig({ ...env, ATREUS_AI_PROVIDER: 'unknown' }), /Unsupported ATREUS_AI_PROVIDER/)
  assert.throws(() => parseServerConfig({ ...env, OPENAI_API_KEY: '' }), /Missing OPENAI_API_KEY/)
})

test('Gemini configuration uses only GEMINI_API_KEY and preserves OpenAI switching', () => {
  const env = {
    ATREUS_EXTENSION_ID: 'a'.repeat(32),
    ATREUS_AI_PROVIDER: 'gemini',
    ATREUS_AI_MODEL: 'gemini-3.5-flash-lite',
    GEMINI_API_KEY: 'gemini-test-placeholder',
    OPENAI_API_KEY: 'openai-test-placeholder',
  }
  assert.deepEqual(parseServerConfig(env), {
    extensionId: env.ATREUS_EXTENSION_ID,
    provider: 'gemini',
    model: env.ATREUS_AI_MODEL,
    apiKey: env.GEMINI_API_KEY,
  })
  assert.throws(() => parseServerConfig({ ...env, GEMINI_API_KEY: '' }), /Missing GEMINI_API_KEY/)
})
