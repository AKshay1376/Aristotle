import { existsSync } from 'node:fs'
import { loadEnvFile } from 'node:process'
import { fileURLToPath } from 'node:url'

export interface ServerConfig {
  extensionId: string
  provider: 'openai' | 'gemini' | 'anthropic' | 'xai' | 'mistral' | 'groq' | 'openai_compatible' | 'ollama'
  model: string
  apiKey: string
}

export class ConfigurationError extends Error {
  constructor(public readonly messages: string[]) {
    super(messages.join('\n'))
  }
}

export function loadServerEnvironment(): void {
  if (process.env.NODE_ENV === 'production') return // Hosting injects secrets; never load workstation files.
  // Both server/index.ts and server-dist/index.js are one directory below .env.
  const path = fileURLToPath(new URL('../.env', import.meta.url))
  if (existsSync(path)) loadEnvFile(path)
}

export function parseServerConfig(env: NodeJS.ProcessEnv): ServerConfig {
  const extensionId = env.ATREUS_EXTENSION_ID?.trim() ?? ''
  const provider = env.ATREUS_AI_PROVIDER?.trim() ?? ''
  const model = env.ATREUS_AI_MODEL?.trim() ?? ''
  const keyNames: Record<string, string> = {
    gemini: 'GEMINI_API_KEY', openai: 'OPENAI_API_KEY', anthropic: 'ANTHROPIC_API_KEY',
    xai: 'XAI_API_KEY', mistral: 'MISTRAL_API_KEY', groq: 'GROQ_API_KEY',
    openai_compatible: 'ATREUS_OPENAI_COMPATIBLE_API_KEY',
  }
  const keyName = keyNames[provider]
  const apiKey = keyName ? env[keyName]?.trim() ?? '' : ''
  const messages: string[] = []

  if (!extensionId) messages.push('Missing ATREUS_EXTENSION_ID')
  else if (!/^[a-p]{32}$/.test(extensionId)) messages.push('Invalid ATREUS_EXTENSION_ID: use the 32-character ID from chrome://extensions.')
  if (!provider) messages.push('Missing ATREUS_AI_PROVIDER')
  else if (!['openai', 'gemini', 'anthropic', 'xai', 'mistral', 'groq', 'openai_compatible', 'ollama'].includes(provider))
    messages.push('Unsupported ATREUS_AI_PROVIDER. Choose a supported server-side provider.')
  if (!model) messages.push('Missing ATREUS_AI_MODEL')
  if (keyName && provider !== 'openai_compatible' && !apiKey) messages.push(`Missing ${keyName}`)
  if (provider === 'openai_compatible' && !env.ATREUS_OPENAI_COMPATIBLE_BASE_URL?.trim())
    messages.push('Missing ATREUS_OPENAI_COMPATIBLE_BASE_URL')
  if (provider === 'ollama' && !env.ATREUS_OLLAMA_BASE_URL?.trim()) messages.push('Missing ATREUS_OLLAMA_BASE_URL')
  if (messages.length) throw new ConfigurationError(messages)

  return { extensionId, provider: provider as ServerConfig['provider'], model, apiKey }
}
