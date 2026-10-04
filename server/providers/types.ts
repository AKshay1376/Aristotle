export interface AnalysisProvider {
  readonly providerName?: string
  readonly modelName?: string
  readonly contextWindowTokens?: number
  readonly analysisPolicy?: {
    singlePassMaxChars: number
    chunkChars: number
    concurrency: number
  }
  generate(system: string, input: string, signal: AbortSignal, onRequest?: () => void,
    output?: { name: string; schema: Record<string, unknown> }): Promise<unknown>
}

export class ProviderError extends Error {
  constructor(
    public readonly code: 'provider_unavailable' | 'provider_request_invalid' | 'invalid_api_key' | 'model_unavailable' | 'rate_limited' | 'request_timeout' | 'network_error' | 'malformed_response' | 'analysis_failed' | 'context_limit',
    message: string,
  ) {
    super(message)
  }
}
