import { randomUUID } from 'node:crypto'
import { AsyncLocalStorage } from 'node:async_hooks'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { databaseFetch } from './databaseTransport'
import { safeDiagnostic } from './debug'

export class CloudAccessError extends Error {
  constructor(public readonly status: number, public readonly code: 'invalid_api_key' | 'backend_unavailable', message: string) { super(message) }
}

export const requestContext = new AsyncLocalStorage<{ requestId: string; route?: string }>()

/** Shared stateless verifier; user-bound database clients remain isolated per request for RLS. */
export function createAuthVerifier(url: string, publicKey: string) {
  const client = createClient(url, publicKey, { global: { fetch: databaseFetch },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } })
  return (authorization: string | undefined) => verifyCloudUser(client, authorization)
}

export async function verifyCloudUser(client: Pick<SupabaseClient, 'auth'>, authorization: string | undefined): Promise<string> {
  const token = /^Bearer ([^\s]+)$/.exec(authorization ?? '')?.[1]
  if (!token || token.length > 8192) throw new CloudAccessError(401, 'invalid_api_key', 'Sign in to use Aristotle cloud features.')
  try {
    const { data, error } = await client.auth.getUser(token)
    if (error) {
      if (!error.status || error.status >= 500) throw new CloudAccessError(503, 'backend_unavailable', 'Session verification is temporarily unavailable. Try again.')
      throw new CloudAccessError(401, 'invalid_api_key', 'Your session expired. Sign in again.')
    }
    if (!data.user?.id) throw new CloudAccessError(401, 'invalid_api_key', 'Your session expired. Sign in again.')
    return data.user.id
  } catch (error) {
    if (error instanceof CloudAccessError) throw error
    throw new CloudAccessError(503, 'backend_unavailable', 'Session verification is temporarily unavailable. Try again.')
  }
}

/** Bounded, account-scoped budgets for one service replica. Edge limits protect auth and health separately. */
export class AccountLimiter {
  private readonly accounts = new Map<string, { until: number; count: number; active: number }>()
  acquire(user: string, now = Date.now()): (() => void) | undefined {
    for (const [id, item] of this.accounts) if (item.until <= now && item.active === 0) this.accounts.delete(id)
    let item = this.accounts.get(user)
    if (!item) {
      if (this.accounts.size >= 10_000) return undefined
      item = { until: now + 60_000, count: 0, active: 0 }
      this.accounts.set(user, item)
    }
    if (item.until <= now) { item.until = now + 60_000; item.count = 0 }
    if (item.count >= 20 || item.active >= 2) return undefined
    item.count++; item.active++
    let released = false
    return () => { if (!released) { released = true; item!.active-- } }
  }
}

export function productionLog(fields: { event: string; requestId?: string; route?: string; status?: number;
  latencyMs?: number; provider?: string; model?: string; task?: string; errorCategory?: string; checked?: number }): void {
  console.log(JSON.stringify(Object.fromEntries(Object.entries({ ...requestContext.getStore(), ...fields }).map(([key, value]) =>
    [key, typeof value === 'string' ? safeDiagnostic(value, '') : value]))))
}

export const newRequestId = () => randomUUID()
export function healthSummary(version: string, memory: boolean, database: boolean, scheduler: boolean) {
  return { ok: true, version, memory: memory ? 'configured' : 'unavailable',
    database: database ? 'configured' : 'unavailable', scheduler: scheduler ? 'enabled' : 'disabled' }
}

export function createReadinessProbe(url: string, publicKey: string) {
  const endpoint = new URL('/rest/v1/rpc/aristotle_readiness', url)
  let cached: { until: number; available: boolean } | undefined
  return async () => {
    if (cached && cached.until > Date.now()) return cached.available
    let available = false
    try {
      // This invoker RPC executes SELECT true in Postgres and has no access to user tables.
      const response = await databaseFetch(endpoint, { method: 'GET',
        headers: { apikey: publicKey, Accept: 'application/json' }, signal: AbortSignal.timeout(3_000) })
      available = response.ok && await response.json() === true
    } catch { /* Dependency errors never escape readiness. */ }
    cached = { until: Date.now() + 10_000, available }
    return available
  }
}

export function publicErrorMessage(code: string): string {
  const messages: Record<string, string> = {
    invalid_api_key: 'Authentication failed. Sign in again; if it persists, contact the service operator.',
    rate_limited: 'Request limit reached. Wait a minute and try again.',
    model_unavailable: 'The selected AI model is unavailable.',
    provider_unavailable: 'The selected service is temporarily unavailable.',
    provider_request_invalid: 'The request could not be processed. Check your selection and try again.',
    malformed_response: 'The service returned an invalid response. Try again.',
    network_error: 'The AI service could not be reached. Try again shortly.',
    request_timeout: 'The request timed out or was cancelled.',
    context_limit: 'This source exceeds the selected model context limit.',
    backend_unavailable: 'The requested service is unavailable.',
    server_error: 'Aristotle could not complete the request. Try again.',
    analysis_failed: 'Analysis could not be completed. Try again.',
  }
  return messages[code] ?? 'The request could not be completed.'
}
