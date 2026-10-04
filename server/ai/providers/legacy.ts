import type { AnalysisProvider } from '../../providers/types'
import type { GenerationAdapter, GenerationRequest, GenerationResponse, ModelDefinition } from '../types'

export class LegacyGenerationAdapter implements GenerationAdapter {
  constructor(readonly model: ModelDefinition, private readonly provider: AnalysisProvider) {}
  async generate(request: GenerationRequest): Promise<GenerationResponse> {
    const start = Date.now()
    const structured = await this.provider.generate(request.system,
      request.messages.map((message) => message.content).join('\n'), request.signal, request.onRequest,
      { name: request.outputName, schema: request.schema })
    return { provider: this.model.provider, model: this.model.id, structured,
      finishReason: 'completed', latencyMs: Date.now() - start }
  }
}
