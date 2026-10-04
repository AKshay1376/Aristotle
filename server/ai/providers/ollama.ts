import type { GenerationAdapter, GenerationRequest, GenerationResponse, ModelDefinition } from '../types'
import { parseStructuredText, postProviderJson } from './http'

export class OllamaAdapter implements GenerationAdapter {
  constructor(readonly model: ModelDefinition, private readonly baseUrl: string) {}
  async generate(request: GenerationRequest): Promise<GenerationResponse> {
    const started = Date.now()
    const raw = await postProviderJson(`${this.baseUrl}/api/chat`, {}, {
      model: this.model.id, stream: false,
      messages: [{ role: 'system', content: request.system }, ...request.messages],
      format: request.schema,
      ...(request.temperature === undefined ? {} : { options: { temperature: request.temperature } }),
    }, request, 'ollama')
    const message = raw.message as { content?: string } | undefined
    const text = message?.content
    return { provider: 'ollama', model: this.model.id, text,
      structured: parseStructuredText(text, 'ollama'),
      usage: { inputTokens: typeof raw.prompt_eval_count === 'number' ? raw.prompt_eval_count : undefined,
        outputTokens: typeof raw.eval_count === 'number' ? raw.eval_count : undefined },
      finishReason: raw.done === true ? 'completed' : 'incomplete', latencyMs: Date.now() - started }
  }
}
