import { DEFAULT_AI_PREFERENCES, validateAIPreferences, type AIPreferences, type GenerationTask } from '../../src/ai/providerPreferences'
import { videoAnalysisSchema } from '../schema'
import { GeminiProvider } from '../providers/gemini'
import { OpenAIProvider } from '../providers/openai'
import { ProviderError, type AnalysisProvider } from '../providers/types'
import type { ServerConfig } from '../config'
import { debugLog } from '../debug'
import { productionLog } from '../production'
import { configuredModels, providerIds, type ProviderConfig } from './registry'
import { routeModels } from './router'
import type { GenerationAdapter, GenerationRequest, GenerationResponse, ModelDefinition } from './types'
import { LegacyGenerationAdapter } from './providers/legacy'
import { ChatCompletionAdapter } from './providers/chat'
import { AnthropicAdapter } from './providers/anthropic'
import { OllamaAdapter } from './providers/ollama'

function adapterFor(config: ProviderConfig): GenerationAdapter {
  const { model, apiKey, baseUrl } = config
  if (model.provider === 'gemini') return new LegacyGenerationAdapter(model, new GeminiProvider(apiKey!, model.id))
  if (model.provider === 'openai') return new LegacyGenerationAdapter(model, new OpenAIProvider(apiKey!, model.id))
  if (model.provider === 'anthropic') return new AnthropicAdapter(model, apiKey!)
  if (model.provider === 'ollama') return new OllamaAdapter(model, baseUrl!)
  const endpoints: Partial<Record<ModelDefinition['provider'], string>> = {
    xai: 'https://api.x.ai/v1/chat/completions',
    mistral: 'https://api.mistral.ai/v1/chat/completions',
    groq: 'https://api.groq.com/openai/v1/chat/completions',
    openai_compatible: `${baseUrl}/chat/completions`,
  }
  return new ChatCompletionAdapter(model, endpoints[model.provider]!, apiKey)
}

export function parseRequestPreferences(raw: string | undefined): AIPreferences {
  if (!raw) return DEFAULT_AI_PREFERENCES
  if (raw.length > 4_000) throw new ProviderError('provider_request_invalid', 'AI preference header is too large.')
  let parsed: unknown
  try { parsed = JSON.parse(decodeURIComponent(raw)) as unknown }
  catch { throw new ProviderError('provider_request_invalid', 'AI preference header is invalid.') }
  const preferences = validateAIPreferences(parsed)
  if (!preferences) throw new ProviderError('provider_request_invalid', 'AI preference header is invalid.')
  return preferences
}

export class AIGateway {
  private readonly adapters: GenerationAdapter[]
  private readonly coolingUntil = new Map<string, number>()
  private readonly localBaseUrl?: string
  private localProbe?: { until: number; status: string }
  constructor(private readonly config: ServerConfig, env: NodeJS.ProcessEnv,
    adapters?: GenerationAdapter[]) {
    const configured = adapters ? [] : configuredModels(config, env)
    this.adapters = adapters ?? configured.map(adapterFor)
    this.localBaseUrl = configured.find((item) => item.model.provider === 'ollama')?.baseUrl
  }

  get models(): ModelDefinition[] { return this.adapters.map((adapter) => adapter.model) }
  get statuses(): Record<string, string> {
    const status = Object.fromEntries(providerIds.map((id) => [id, 'not_configured']))
    for (const adapter of this.adapters) status[adapter.model.provider] =
      this.coolingUntil.get(`${adapter.model.provider}:${adapter.model.id}`)! > Date.now() ? 'temporarily_unavailable' : 'configured'
    return status
  }
  async healthStatuses(): Promise<Record<string, string>> {
    const status = this.statuses
    const model = this.adapters.find((adapter) => adapter.model.provider === 'ollama')?.model.id
    if (!this.localBaseUrl || !model) return status
    if (!this.localProbe || this.localProbe.until < Date.now()) {
      let localStatus = 'offline'
      try {
        const response = await fetch(`${this.localBaseUrl}/api/tags`,
          { signal: AbortSignal.timeout(800), redirect: 'error' })
        if (response.ok) {
          const payload = await response.json() as { models?: { name?: string; model?: string }[] }
          localStatus = payload.models?.some((item) => item.name === model || item.model === model)
            ? 'available' : 'model_unavailable'
        }
      } catch { /* Local model service may be stopped. */ }
      this.localProbe = { until: Date.now() + 10_000, status: localStatus }
    }
    status.ollama = this.localProbe.status
    return status
  }
  candidates(task: GenerationTask, preferences: AIPreferences): GenerationAdapter[] {
    const cooling = new Set([...this.coolingUntil].filter(([, until]) => until > Date.now()).map(([key]) => key))
    const choice = preferences.tasks?.[task] ?? preferences.default
    const models = routeModels(this.adapters, this.config.provider, task, preferences, cooling)
    if (!models.length) throw new ProviderError(choice.provider === 'auto' ? 'provider_unavailable' : 'model_unavailable',
      choice.provider === 'auto' ? 'No configured generation provider is available.' :
        `Selected ${choice.provider} model is not configured on the local server.`)
    return models
  }
  identity(task: GenerationTask, preferences: AIPreferences): string {
    const model = this.candidates(task, preferences)[0].model
    return `${model.provider}:${model.id}`
  }

  async run<T>(task: GenerationTask, preferences: AIPreferences,
    operation: (provider: AnalysisProvider) => Promise<T>): Promise<{ value: T; provider: string; model: string }> {
    const candidates = this.candidates(task, preferences)
    const ordered = preferences.fallbackEnabled ? candidates : candidates.slice(0, 1)
    let lastError: unknown
    for (const [index, adapter] of ordered.entries()) {
      let succeeded = 0, providerRequests = 0
      const started = Date.now()
      const provider: AnalysisProvider = {
        providerName: adapter.model.provider, modelName: adapter.model.id,
        contextWindowTokens: adapter.model.contextWindow,
        analysisPolicy: { singlePassMaxChars: Infinity, chunkChars: Infinity, concurrency: 1 },
        generate: async (system, input, signal, onRequest, output) => {
          const estimatedTokens = Math.ceil((system.length + input.length +
            JSON.stringify(output?.schema ?? videoAnalysisSchema).length) / 3)
          if (adapter.model.contextWindow && estimatedTokens + 2_000 > adapter.model.contextWindow)
            throw new ProviderError('context_limit', `${adapter.model.provider} model cannot fit this request in its configured context window.`)
          const request: GenerationRequest = { task, system, messages: [{ role: 'user', content: input }],
            schema: output?.schema ?? videoAnalysisSchema, outputName: output?.name ?? 'video_analysis',
            signal, onRequest: () => { providerRequests++; onRequest?.() } }
          const result: GenerationResponse = await adapter.generate(request)
          if (process.env.NODE_ENV === 'production') productionLog({ event: 'provider_completed', task,
            provider: result.provider, model: result.model, latencyMs: result.latencyMs, status: 200 })
          succeeded++
          debugLog('Gateway', `task=${task} provider=${result.provider} model=${result.model} ` +
            `latencyMs=${result.latencyMs} inputTokens=${result.usage?.inputTokens ?? 'unknown'} ` +
            `outputTokens=${result.usage?.outputTokens ?? 'unknown'} fallbackCount=${index} ` +
            `requestCount=${providerRequests} success=true`)
          return result.structured
        },
      }
      try { return { value: await operation(provider), provider: adapter.model.provider, model: adapter.model.id } }
      catch (error) {
        lastError = error
        const code = error instanceof ProviderError ? error.code : 'analysis_failed'
        if (process.env.NODE_ENV === 'production') productionLog({ event: 'provider_failed', task,
          provider: adapter.model.provider, model: adapter.model.id, errorCategory: code, latencyMs: Date.now() - started })
        debugLog('Gateway', `task=${task} provider=${adapter.model.provider} model=${adapter.model.id} ` +
          `fallbackCount=${index} success=false category=${code} generated=${succeeded} ` +
          `requestCount=${providerRequests} latencyMs=${Date.now() - started}`)
        // A network drop or timeout may occur after generation; do not risk a second paid call.
        const retryable = ['rate_limited', 'provider_unavailable', 'model_unavailable', 'context_limit'].includes(code)
        if (!retryable || succeeded || index === ordered.length - 1) throw error
        this.coolingUntil.set(`${adapter.model.provider}:${adapter.model.id}`, Date.now() + 30_000)
      }
    }
    throw lastError
  }
}
