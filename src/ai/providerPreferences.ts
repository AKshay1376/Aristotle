export const GENERATION_TASKS = [
  'quick_summary', 'video_analysis', 'long_video_section', 'long_video_merge',
  'article_analysis', 'x_analysis', 'product_analysis', 'current_source_ask',
  'memory_ask', 'apply_to_context',
] as const
export type GenerationTask = typeof GENERATION_TASKS[number]
export const GENERATION_PROVIDERS = [
  'gemini', 'openai', 'anthropic', 'xai', 'mistral', 'groq', 'openai_compatible', 'ollama',
] as const
export type GenerationProviderId = typeof GENERATION_PROVIDERS[number]
export type ModelChoice = { provider: GenerationProviderId; model: string } | { provider: 'auto' }
export interface AIPreferences {
  default: ModelChoice
  tasks?: Partial<Record<GenerationTask, ModelChoice>>
  fallbackEnabled: boolean
}
export const DEFAULT_AI_PREFERENCES: AIPreferences = { default: { provider: 'auto' }, fallbackEnabled: true }

export function validModelChoice(input: unknown): ModelChoice | undefined {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return undefined
  const value = input as Record<string, unknown>
  if (value.provider === 'auto') return { provider: 'auto' }
  if (typeof value.provider !== 'string' || !GENERATION_PROVIDERS.includes(value.provider as GenerationProviderId) ||
    typeof value.model !== 'string' || !value.model.trim() || value.model.length > 150) return undefined
  return { provider: value.provider as GenerationProviderId, model: value.model.trim() }
}

export function validateAIPreferences(input: unknown): AIPreferences | undefined {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return undefined
  const value = input as Record<string, unknown>
  const choice = validModelChoice(value.default)
  if (!choice || typeof value.fallbackEnabled !== 'boolean') return undefined
  const tasks: AIPreferences['tasks'] = {}
  if (value.tasks !== undefined) {
    if (!value.tasks || typeof value.tasks !== 'object' || Array.isArray(value.tasks)) return undefined
    for (const [task, taskChoice] of Object.entries(value.tasks)) {
      if (!GENERATION_TASKS.includes(task as GenerationTask)) return undefined
      const parsed = validModelChoice(taskChoice)
      if (!parsed) return undefined
      tasks[task as GenerationTask] = parsed
    }
  }
  return { default: choice, fallbackEnabled: value.fallbackEnabled,
    ...(Object.keys(tasks).length ? { tasks } : {}) }
}
