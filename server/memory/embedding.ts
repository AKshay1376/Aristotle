import { ProviderError } from '../providers/types'

export interface EmbeddingProvider {
  readonly model: string
  readonly dimensions: number
  embedDocument(title: string, text: string, signal: AbortSignal): Promise<number[]>
  embedQuery(query: string, signal: AbortSignal): Promise<number[]>
}

export class GeminiEmbeddingProvider implements EmbeddingProvider {
  readonly dimensions = 768
  constructor(private readonly apiKey: string, readonly model = 'gemini-embedding-2') {}

  embedDocument(title: string, text: string, signal: AbortSignal): Promise<number[]> {
    return this.embed(`title: ${title} | text: ${text}`, signal)
  }
  embedQuery(query: string, signal: AbortSignal): Promise<number[]> {
    return this.embed(`task: search result | query: ${query}`, signal)
  }

  private async embed(text: string, signal: AbortSignal): Promise<number[]> {
    let response: Response
    const timeout = AbortSignal.timeout(30_000)
    try {
      response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${this.model}:embedContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': this.apiKey },
        body: JSON.stringify({ model: `models/${this.model}`, content: { parts: [{ text }] }, output_dimensionality: this.dimensions }),
        signal: AbortSignal.any([signal, timeout]),
        redirect: 'error',
      })
    } catch {
      if (signal.aborted || timeout.aborted) throw new ProviderError('request_timeout', 'Embedding request timed out or was cancelled.')
      throw new ProviderError('network_error', 'Embedding service could not be reached.')
    }
    if (!response.ok) {
      if (response.status === 401 || response.status === 403) throw new ProviderError('invalid_api_key', 'Gemini embedding key is invalid or lacks access.')
      if (response.status === 429) throw new ProviderError('rate_limited', 'Gemini embedding quota or rate limit reached.')
      if (response.status === 404) throw new ProviderError('model_unavailable', 'The configured embedding model is unavailable.')
      if (response.status >= 500) throw new ProviderError('provider_unavailable', 'Gemini embedding service is temporarily unavailable.')
      throw new ProviderError('provider_request_invalid', `Gemini rejected the embedding request (HTTP ${response.status}).`)
    }
    const payload = await response.json().catch(() => undefined) as { embedding?: { values?: unknown } } | undefined
    const values = payload?.embedding?.values
    if (!Array.isArray(values) || values.length !== this.dimensions || values.some((value) => typeof value !== 'number' || !Number.isFinite(value))) {
      throw new ProviderError('malformed_response', 'Gemini returned an invalid embedding.')
    }
    return values as number[]
  }
}
