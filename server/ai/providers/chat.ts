import type { GenerationAdapter, GenerationRequest, GenerationResponse, ModelDefinition } from '../types'
import { parseStructuredText, postProviderJson, schemaInstructions } from './http'
import { fetchPublicEndpoint } from './publicEndpoint'

export class ChatCompletionAdapter implements GenerationAdapter {
  constructor(readonly model: ModelDefinition, private readonly endpoint: string,
    private readonly apiKey: string | undefined,
    private readonly publicTransport = fetchPublicEndpoint) {}

  async generate(request: GenerationRequest): Promise<GenerationResponse> {
    const started = Date.now()
    const system = this.model.provider === 'mistral' ? request.system :
      `${request.system}\n${schemaInstructions(request.schema)}`
    const body = {
      model: this.model.id,
      messages: [{ role: 'system', content: system }, ...request.messages],
      stream: false,
      ...(request.temperature === undefined ? {} : { temperature: request.temperature }),
      ...(request.maxOutputTokens === undefined ? {} : { max_tokens: request.maxOutputTokens }),
      ...(this.model.provider === 'mistral' ? { response_format: { type: 'json_schema',
        json_schema: { name: request.outputName, schema: request.schema } } } : {}),
    }
    const raw = await postProviderJson(this.endpoint,
      this.apiKey ? { Authorization: `Bearer ${this.apiKey}` } : {}, body, request, this.model.provider, this.publicTransport)
    const choices = raw.choices as { message?: { content?: string | { type?: string; text?: string }[] }; finish_reason?: string }[] | undefined
    const content = choices?.[0]?.message?.content
    const text = typeof content === 'string' ? content : Array.isArray(content)
      ? content.filter((part) => part.type === 'text').map((part) => part.text ?? '').join('') : undefined
    const usage = raw.usage as { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number } | undefined
    return { provider: this.model.provider, model: this.model.id,
      structured: parseStructuredText(text, this.model.provider), text,
      usage: usage ? { inputTokens: usage.prompt_tokens, outputTokens: usage.completion_tokens,
        totalTokens: usage.total_tokens } : undefined,
      finishReason: choices?.[0]?.finish_reason, latencyMs: Date.now() - started }
  }
}
