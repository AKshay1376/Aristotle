import type { ServerConfig } from '../config'
import { isIP } from 'node:net'
import type { GenerationProviderId } from '../../src/ai/providerPreferences'
import type { ModelDefinition } from './types'

const definitions: { id: GenerationProviderId; key?: string; model: string; native: boolean; base?: string }[] = [
  { id: 'gemini', key: 'GEMINI_API_KEY', model: 'ATREUS_GEMINI_MODEL', native: true },
  { id: 'openai', key: 'OPENAI_API_KEY', model: 'ATREUS_OPENAI_MODEL', native: true },
  { id: 'anthropic', key: 'ANTHROPIC_API_KEY', model: 'ATREUS_ANTHROPIC_MODEL', native: true },
  { id: 'xai', key: 'XAI_API_KEY', model: 'ATREUS_XAI_MODEL', native: false },
  { id: 'mistral', key: 'MISTRAL_API_KEY', model: 'ATREUS_MISTRAL_MODEL', native: true },
  { id: 'groq', key: 'GROQ_API_KEY', model: 'ATREUS_GROQ_MODEL', native: false },
  { id: 'openai_compatible', key: 'ATREUS_OPENAI_COMPATIBLE_API_KEY',
    model: 'ATREUS_OPENAI_COMPATIBLE_MODEL', native: false, base: 'ATREUS_OPENAI_COMPATIBLE_BASE_URL' },
  { id: 'ollama', model: 'ATREUS_OLLAMA_MODEL', native: true, base: 'ATREUS_OLLAMA_BASE_URL' },
]

export interface ProviderConfig { model: ModelDefinition; apiKey?: string; baseUrl?: string }

export function validateProviderUrl(raw: string, localOnly = false): string {
  const url = new URL(raw)
  const hostname = url.hostname.toLowerCase()
  const loopback = ['127.0.0.1', 'localhost', '[::1]'].includes(hostname)
  const address = hostname.replace(/^\[|\]$/g, '')
  // Configured remote endpoints must have a public DNS name. Local AI is an
  // explicit loopback exception; private IP literals and metadata hosts are not.
  const internal = !loopback && (Boolean(isIP(address)) ||
    /(?:^|\.)(?:localhost|local|internal|lan)$/.test(hostname))
  if ((localOnly ? !loopback || !['http:', 'https:'].includes(url.protocol) : url.protocol !== 'https:' || loopback) ||
    internal || url.port === '0' ||
    (localOnly && (!loopback || url.pathname !== '/')) || url.username || url.password || url.search || url.hash) {
    throw new Error('Remote provider endpoints require public HTTPS. Only Ollama may use a loopback root URL. Credentials and query parameters are not allowed.')
  }
  return url.href.replace(/\/$/, '')
}

export function configuredModels(config: ServerConfig, env: NodeJS.ProcessEnv): ProviderConfig[] {
  return definitions.flatMap((definition) => {
    const model = (definition.id === config.provider ? config.model : env[definition.model])?.trim()
    const apiKey = definition.id === config.provider ? config.apiKey : definition.key ? env[definition.key]?.trim() : undefined
    const rawBase = definition.base ? env[definition.base]?.trim() : undefined
    if (!model || (definition.key && definition.id !== 'openai_compatible' && !apiKey) ||
      (definition.base && !rawBase)) return []
    const baseUrl = rawBase ? validateProviderUrl(rawBase, definition.id === 'ollama') : undefined
    const configuredWindow = Number(env[`ATREUS_${definition.id.toUpperCase()}_CONTEXT_TOKENS`])
    const contextWindow = Number.isInteger(configuredWindow) && configuredWindow >= 2_000 ? configuredWindow : undefined
    const native = definition.native
    return [{ model: { id: model, provider: definition.id, displayName: `${definition.id} · ${model}`,
      capabilities: ['text-generation', 'structured-output', ...(contextWindow && contextWindow >= 32_000 ? ['long-context' as const] : [])],
      contextWindow, supportsStructuredOutput: native, supportsStreaming: false, enabled: true,
      costTier: 'unknown' as const, speedTier: 'unknown' as const }, apiKey, baseUrl }]
  })
}

export const providerIds = definitions.map((definition) => definition.id)
