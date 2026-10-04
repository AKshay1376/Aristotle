import { ConfigurationError } from './config'

export function parseRuntimeConfig(env: NodeJS.ProcessEnv) {
  const environment = env.NODE_ENV || 'development'
  const errors: string[] = []
  if (!['development', 'production', 'test'].includes(environment)) errors.push('Invalid NODE_ENV')
  const production = environment === 'production'
  if (production && !env.PORT?.trim()) errors.push('Missing PORT')
  const port = Number(env.PORT || 8765)
  if (!Number.isInteger(port) || port < 1 || port > 65535) errors.push('Invalid PORT')
  // Hosted scheduling is opt-in until its database lease, service role and search provider are configured.
  const schedulerEnabled = env.ATREUS_SCHEDULER_ENABLED === 'true' || (!production && env.ATREUS_SCHEDULER_ENABLED !== 'false')
  if (env.ATREUS_SCHEDULER_ENABLED && !['true', 'false'].includes(env.ATREUS_SCHEDULER_ENABLED)) errors.push('Invalid ATREUS_SCHEDULER_ENABLED')
  const schedulerIntervalMs = Number(env.ATREUS_SCHEDULER_INTERVAL_MS || (production ? 300_000 : 3_600_000))
  if (!Number.isInteger(schedulerIntervalMs) || schedulerIntervalMs < 60_000 || schedulerIntervalMs > 3_600_000) errors.push('Invalid ATREUS_SCHEDULER_INTERVAL_MS')
  if (production) {
    const hasSupabaseUrl = Boolean(env.VITE_SUPABASE_URL?.trim())
    const hasSupabaseKey = Boolean(env.VITE_SUPABASE_ANON_KEY?.trim())
    if (hasSupabaseUrl !== hasSupabaseKey)
      errors.push('Configure VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY together.')
    for (const name of schedulerEnabled ? ['VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY',
      'SUPABASE_SERVICE_ROLE_KEY', 'SERPAPI_API_KEY'] : []) {
      if (!env[name]?.trim()) errors.push(`Missing ${name}`)
    }
    if (hasSupabaseUrl) {
      try {
        const url = new URL(env.VITE_SUPABASE_URL || '')
        if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash ||
          !url.hostname.includes('.') || /(?:^|\.)(?:localhost|local|internal|lan)$/.test(url.hostname) ||
          /^[\d.]+$/.test(url.hostname) || url.hostname.includes(':')) throw new Error()
      } catch { errors.push('Invalid VITE_SUPABASE_URL: production requires public HTTPS.') }
    }
    const publicKey = env.VITE_SUPABASE_ANON_KEY?.trim() ?? ''
    if (publicKey.startsWith('sb_secret_')) errors.push('VITE_SUPABASE_ANON_KEY must be a public key.')
    if (publicKey.split('.').length === 3) {
      try {
        if (JSON.parse(Buffer.from(publicKey.split('.')[1], 'base64url').toString()).role !== 'anon')
          errors.push('VITE_SUPABASE_ANON_KEY must have the anon role.')
      } catch { errors.push('Invalid VITE_SUPABASE_ANON_KEY.') }
    }
    if (env.ATREUS_AI_PROVIDER === 'ollama' || env.ATREUS_OLLAMA_BASE_URL || env.ATREUS_OLLAMA_MODEL)
      errors.push('Ollama must run in the local development server, never in the hosted backend.')
    if (env.ATREUS_DEBUG === 'true') errors.push('ATREUS_DEBUG must be false in production.')
  }
  if (errors.length) throw new ConfigurationError(errors)
  return { production, port, host: production ? '0.0.0.0' : '127.0.0.1', schedulerEnabled, schedulerIntervalMs }
}

export function originAllowed(origin: string | undefined, extensionId: string): boolean {
  return origin === `chrome-extension://${extensionId}`
}
