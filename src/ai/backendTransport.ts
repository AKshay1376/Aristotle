import { backendConfig, backendForTask, LOCAL_BACKEND_URL } from '../config/backend'
import { getCloudClient } from '../cloud/client'
import { captureStorageScope } from '../cloud/scope'
import { readAIPreferences } from './preferenceStore'
import type { GenerationTask } from './providerPreferences'
import { markLocalServerOffline, markLocalServerOnline } from './serverStatus'

export async function backendFetch(path: string, options: RequestInit = {}, task?: GenerationTask): Promise<Response> {
  const scope = captureStorageScope()
  const tasks: Record<string, GenerationTask> = { '/api/analyze-video': 'video_analysis',
    '/api/analyze-video/progress': 'video_analysis', '/api/analyze-article': 'article_analysis',
    '/api/analyze-x': 'x_analysis', '/api/analyze-product': 'product_analysis', '/api/ask': 'current_source_ask',
    '/api/apply': 'apply_to_context', '/api/memory/ask': 'memory_ask' }
  task ??= path.startsWith('/health') ?
    (new URL(path, backendConfig.url).searchParams.get('task') ?? 'quick_summary') as GenerationTask : tasks[path.split('?')[0]]
  const preferences = await readAIPreferences()
  const base = task ? backendForTask(backendConfig, preferences, task) : backendConfig.url
  const headers = new Headers(options.headers)
  // Local generation is explicit and never silently falls back to a paid cloud provider.
  if (base === LOCAL_BACKEND_URL && backendConfig.production) {
    const choice = (task ? preferences.tasks?.[task] : undefined) ?? preferences.default
    headers.set('X-Atreus-AI-Preference', encodeURIComponent(JSON.stringify({
      default: choice, fallbackEnabled: false,
    })))
  }
  if (backendConfig.production && base !== LOCAL_BACKEND_URL && path.startsWith('/api/')) {
    const client = getCloudClient()
    const session = client ? await client.auth.getSession() : undefined
    scope.assertCurrent()
    if (session?.error || !session?.data.session) return new Response(JSON.stringify({ ok: false,
      error: { code: 'invalid_api_key', message: 'Sign in to use Aristotle cloud features.' } }),
      { status: 401, headers: { 'Content-Type': 'application/json' } })
    headers.set('Authorization', `Bearer ${session.data.session.access_token}`)
  }
  scope.assertCurrent()
  try {
    const response = await fetch(`${base}${path}`, { ...options, headers, credentials: 'omit', redirect: 'error' })
    if (base === LOCAL_BACKEND_URL) markLocalServerOnline()
    return response
  } catch (error) {
    if (base === LOCAL_BACKEND_URL && !options.signal?.aborted) markLocalServerOffline()
    throw error
  }
}

/** Advertise only local Ollama models alongside cloud models in the existing settings UI. */
export async function backendHealth(options: RequestInit): Promise<Response> {
  let cloud: Response
  try {
    cloud = await fetch(`${backendConfig.url}/health`, { ...options, credentials: 'omit', redirect: 'error' })
    if (!backendConfig.production) markLocalServerOnline()
  } catch (error) {
    if (!backendConfig.production && !options.signal?.aborted) markLocalServerOffline()
    throw error
  }
  if (!backendConfig.production || !cloud.ok) return cloud
  const value = await cloud.json()
  try {
    const local = await fetch(`${LOCAL_BACKEND_URL}/health`, { ...options,
      credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(1_000) })
    if (local.ok) {
      const localValue = await local.json()
      value.models = [...(value.models ?? []), ...(localValue.models ?? []).filter((model: { provider: string }) => model.provider === 'ollama')]
      value.generationProviders.ollama = localValue.generationProviders?.ollama ?? 'not_configured'
    }
  } catch { /* Local AI is optional; cloud functionality remains available. */ }
  const headers = new Headers(cloud.headers)
  headers.delete('Content-Length')
  return new Response(JSON.stringify(value), { status: cloud.status, headers })
}
