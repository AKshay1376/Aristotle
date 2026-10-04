import { OpenAIProvider } from './openai'
import { GeminiProvider } from './gemini'
import type { AnalysisProvider } from './types'
import type { ServerConfig } from '../config'

export function createProvider(config: ServerConfig): AnalysisProvider {
  return config.provider === 'gemini'
    ? new GeminiProvider(config.apiKey, config.model)
    : new OpenAIProvider(config.apiKey, config.model)
}
