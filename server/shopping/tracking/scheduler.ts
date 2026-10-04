import type { SupabaseClient } from '@supabase/supabase-js'
import { safeDiagnostic } from '../../debug'
import type { ProductSearchProvider } from '../providers/types'
import type { TrackingRepository } from './repository'
import { checkTrackedProduct } from './tracker'
import { withSchedulerLease } from './lease'
import { productionLog } from '../../production'
import { withDatabaseSignal } from '../../databaseTransport'

const activeCloudRuns = new WeakSet<SupabaseClient>()

const runningOwners = new Set<string>()
export async function runDueChecks(ownerId: string, repository: TrackingRepository,
  provider: ProductSearchProvider | undefined, signal: AbortSignal, now = Date.now(), limit = 5): Promise<number> {
  if (runningOwners.has(ownerId)) return 0
  runningOwners.add(ownerId)
  try {
    const due = (await repository.list(ownerId)).filter(({ product }) => product.trackingEnabled &&
      (product.nextCheckAt ?? 0) <= now).slice(0, limit)
    let checked = 0
    for (const record of due) {
      if (signal.aborted) break
      await checkTrackedProduct(ownerId, record.product.id, repository, provider, signal, now)
      checked++
    }
    return checked
  } finally { runningOwners.delete(ownerId) }
}

/** A service-role deployment can enumerate due users; all writes still use explicit owner IDs. */
export async function runCloudDueChecks(db: SupabaseClient, repository: TrackingRepository,
  provider: ProductSearchProvider | undefined, signal: AbortSignal, now = Date.now(), limit = 10): Promise<number> {
  if (activeCloudRuns.has(db)) return 0
  activeCloudRuns.add(db)
  try {
  const result = await db.from('tracked_products').select('id,user_id').eq('tracking_enabled', true)
    .lte('next_check_at', new Date(now).toISOString()).order('next_check_at').limit(limit)
  if (result.error) throw result.error
  let checked = 0
  for (const row of result.data ?? []) {
    if (signal.aborted) break
    await checkTrackedProduct(String(row.user_id), String(row.id), repository, provider, signal, now)
    checked++
  }
  return checked
  } finally { activeCloudRuns.delete(db) }
}

export function startTrackingScheduler(guest: TrackingRepository,
  service: { db: SupabaseClient; repository: TrackingRepository } | undefined,
  provider: ProductSearchProvider | undefined,
  options: { production?: boolean; intervalMs?: number } = {}): () => void {
  let running = false
  let stopped = false
  let controller: AbortController | undefined
  const tick = async () => {
    if (stopped || running || !provider) return
    running = true
    try {
      controller = new AbortController()
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(120_000)])
      if (!options.production) await runDueChecks('guest', guest, provider, signal)
      const started = Date.now()
      const checked = service ? options.production
        ? await withSchedulerLease(service.db, () => withDatabaseSignal(signal,
          () => runCloudDueChecks(service.db, service.repository, provider, signal)))
        : await runCloudDueChecks(service.db, service.repository, provider, signal) : 0
      if (options.production) productionLog({ event: 'scheduler_completed', checked, latencyMs: Date.now() - started })
    } catch (error) {
      if (options.production) productionLog({ event: 'scheduler_failed', errorCategory: 'tracking_failed' })
      else console.error('[Aristotle tracking] Scheduled check failed:', safeDiagnostic(error, ''))
    } finally { running = false }
  }
  const timer = setInterval(() => { void tick() }, options.intervalMs ?? 60 * 60 * 1000)
  timer.unref()
  if (options.production) void tick()
  return () => { stopped = true; clearInterval(timer); controller?.abort() }
}
