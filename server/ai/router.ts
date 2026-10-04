import type { AIPreferences, GenerationTask, ModelChoice } from '../../src/ai/providerPreferences'
import type { GenerationAdapter } from './types'

export function routeModels(adapters: GenerationAdapter[], primaryProvider: string, task: GenerationTask,
  preferences: AIPreferences, unavailable: Set<string> = new Set()): GenerationAdapter[] {
  const choice: ModelChoice = preferences.tasks?.[task] ?? preferences.default
  const compatible = adapters.filter((adapter) => adapter.model.enabled &&
    adapter.model.capabilities.includes('text-generation') &&
    adapter.model.capabilities.includes('structured-output'))
  const ordered = compatible.sort((left, right) => {
    const rank = (adapter: GenerationAdapter) =>
      (adapter.model.provider === primaryProvider ? 0 : 10) +
      (adapter.model.supportsStructuredOutput ? 0 : 2) +
      (unavailable.has(`${adapter.model.provider}:${adapter.model.id}`) ? 100 : 0)
    return rank(left) - rank(right)
  })
  if (choice.provider === 'auto') return ordered
  const manual = ordered.find((adapter) => adapter.model.provider === choice.provider && adapter.model.id === choice.model)
  if (!manual) return []
  if (preferences.fallbackEnabled && unavailable.has(`${manual.model.provider}:${manual.model.id}`)) {
    const availableFallbacks = ordered.filter((adapter) => adapter !== manual &&
      !unavailable.has(`${adapter.model.provider}:${adapter.model.id}`))
    if (availableFallbacks.length) return [...availableFallbacks, manual]
  }
  return [manual, ...ordered.filter((adapter) => adapter !== manual)]
}
