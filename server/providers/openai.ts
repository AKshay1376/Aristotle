import { videoAnalysisSchema } from '../schema'
import { ProviderError, type AnalysisProvider } from './types'

type ResponsePayload = {
  status?: string
  output?: { type?: string; content?: { type?: string; text?: string }[] }[]
}

type ErrorPayload = { error?: { code?: string; param?: string } }

export class OpenAIProvider implements AnalysisProvider {
  readonly providerName = 'openai'
  get modelName(): string { return this.model }
  constructor(private readonly apiKey: string, private readonly model: string) {}

  async generate(system: string, input: string, signal: AbortSignal, _onRequest?: () => void,
    output?: { name: string; schema: Record<string, unknown> }): Promise<unknown> {
    const timeout = AbortSignal.timeout(60_000)
    let response: Response
    try {
      _onRequest?.()
      response = await fetch('https://api.openai.com/v1/responses', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: this.model,
          input: [
            { role: 'system', content: system },
            { role: 'user', content: input },
          ],
          text: {
            format: {
              type: 'json_schema',
              name: output?.name ?? 'video_analysis',
              strict: true,
              schema: output?.schema ?? videoAnalysisSchema,
            },
          },
          store: false,
        }),
        signal: AbortSignal.any([signal, timeout]),
        redirect: 'error',
      })
    } catch (error) {
      if (signal.aborted || timeout.aborted) throw new ProviderError('request_timeout', 'AI request timed out.')
      throw new ProviderError('provider_unavailable', 'AI provider could not be reached.')
    }
    if (!response.ok) {
      const failure = await response.json().catch(() => undefined) as ErrorPayload | undefined
      if (response.status === 401 || response.status === 403) {
        throw new ProviderError('invalid_api_key', 'Invalid OPENAI_API_KEY or insufficient provider access. Check the server .env file.')
      }
      if (response.status === 429) {
        throw new ProviderError('rate_limited', 'AI provider rate limit reached. Try again later.')
      }
      if (response.status === 404 || (response.status === 400 && (
        failure?.error?.code === 'model_not_found' || failure?.error?.param === 'model'
      ))) {
        throw new ProviderError('model_unavailable', 'The configured AI model is unavailable. Check ATREUS_AI_MODEL in the server .env file.')
      }
      if (response.status >= 500) {
        throw new ProviderError('provider_unavailable', 'AI provider is temporarily unavailable. Try again later.')
      }
      throw new ProviderError('analysis_failed', `AI provider rejected the request (HTTP ${response.status}).`)
    }
    let payload: ResponsePayload
    try {
      payload = await response.json() as ResponsePayload
    } catch {
      if (signal.aborted || timeout.aborted) throw new ProviderError('request_timeout', 'AI request timed out.')
      throw new ProviderError('malformed_response', 'AI provider returned invalid JSON.')
    }
    if (payload.status !== 'completed') {
      throw new ProviderError('analysis_failed', 'AI provider did not complete the analysis.')
    }
    const text = payload.output?.flatMap((item) => item.content ?? [])
      .find((item) => item.type === 'output_text')?.text
    if (!text) throw new ProviderError('malformed_response', 'AI provider returned no structured output.')
    try {
      return JSON.parse(text) as unknown
    } catch {
      throw new ProviderError('malformed_response', 'AI provider returned malformed structured output.')
    }
  }
}
