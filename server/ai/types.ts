import type { GenerationProviderId, GenerationTask } from '../../src/ai/providerPreferences'

export type Capability = 'text-generation' | 'structured-output' | 'long-context' | 'vision' | 'tool-use'
export interface ModelDefinition {
  id: string
  provider: GenerationProviderId
  displayName: string
  capabilities: Capability[]
  contextWindow?: number
  supportsStructuredOutput: boolean
  supportsStreaming: boolean
  enabled: boolean
  costTier: 'free' | 'low' | 'standard' | 'premium' | 'unknown'
  speedTier: 'fast' | 'standard' | 'slow' | 'unknown'
}
export interface GenerationRequest {
  task: GenerationTask
  system: string
  messages: { role: 'user' | 'assistant'; content: string }[]
  schema: Record<string, unknown>
  outputName: string
  signal: AbortSignal
  onRequest?: () => void
  requestId?: string
  temperature?: number
  maxOutputTokens?: number
}
export interface GenerationResponse {
  provider: GenerationProviderId
  model: string
  text?: string
  structured?: unknown
  usage?: { inputTokens?: number; outputTokens?: number; totalTokens?: number }
  finishReason?: string
  latencyMs: number
}
export interface GenerationAdapter {
  readonly model: ModelDefinition
  generate(request: GenerationRequest): Promise<GenerationResponse>
}
