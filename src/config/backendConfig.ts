import type { AIPreferences, GenerationTask } from '../ai/providerPreferences'

export const LOCAL_BACKEND_URL = 'http://127.0.0.1:8765'

/** Public build configuration only. Provider credentials never belong here. */
export function resolveBackendConfig(env: Record<string, unknown>) {
  const environment = env.VITE_ATREUS_ENVIRONMENT ?? 'development'
  if (!['development', 'production'].includes(String(environment))) throw new Error('Invalid extension environment.')
  const production = environment === 'production'
  const raw = String(env.VITE_ATREUS_BACKEND_URL ?? (production ? '' : LOCAL_BACKEND_URL)).trim()
  let url: URL
  try { url = new URL(raw) } catch { throw new Error('Configure VITE_ATREUS_BACKEND_URL before building.') }
  const local = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)
  if (url.username || url.password || url.search || url.hash || url.pathname !== '/' ||
    (production ? url.protocol !== 'https:' || local || !url.hostname.includes('.') ||
      /(?:^|\.)(?:local|internal|lan)$/.test(url.hostname) || /^[\d.]+$/.test(url.hostname) || url.hostname.includes(':')
      : !local || !['http:', 'https:'].includes(url.protocol))) throw new Error('Invalid backend URL for this environment.')
  return { production, url: url.origin }
}

export function backendForTask(config: ReturnType<typeof resolveBackendConfig>, preferences: AIPreferences,
  task?: GenerationTask): string {
  const choice = (task ? preferences.tasks?.[task] : undefined) ?? preferences.default
  return choice.provider === 'ollama' ? LOCAL_BACKEND_URL : config.url
}


