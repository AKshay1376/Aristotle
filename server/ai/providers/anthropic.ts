import type { GenerationAdapter, GenerationRequest, GenerationResponse, ModelDefinition } from '../types'
import { parseStructuredText, postProviderJson } from './http'

export class AnthropicAdapter implements GenerationAdapter {
  constructor(readonly model: ModelDefinition, private readonly apiKey: string) {}
  async generate(request: GenerationRequest): Promise<GenerationResponse> {
    const started = Date.now()
    const raw = await postProviderJson('https://api.anthropic.com/v1/messages', {
      'x-api-key': this.apiKey, 'anthropic-version': '2023-06-01',
    }, { model: this.model.id, max_tokens: request.maxOutputTokens ?? 8_192,
      system: request.system, messages: request.messages,
      output_config: { format: { type: 'json_schema', schema: request.schema } },
    }, request, 'anthropic')
    const content = raw.content as { type?: string; text?: string }[] | undefined
    const text = content?.filter((part) => part.type === 'text').map((part) => part.text ?? '').join('')
    const usage = raw.usage as { input_tokens?: number; output_tokens?: number } | undefined
    return { provider: 'anthropic', model: this.model.id, text,
      structured: parseStructuredText(text, 'anthropic'),
      usage: usage ? { inputTokens: usage.input_tokens, outputTokens: usage.output_tokens,
        totalTokens: (usage.input_tokens ?? 0) + (usage.output_tokens ?? 0) } : undefined,
      finishReason: typeof raw.stop_reason === 'string' ? raw.stop_reason : undefined,
      latencyMs: Date.now() - started }
  }
}
