import { randomUUID } from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'

/** RPC is service-role-only; the token prevents an old worker releasing a newer lease. */
export async function withSchedulerLease(db: Pick<SupabaseClient, 'rpc'>, run: () => Promise<number>): Promise<number> {
  const holder = randomUUID()
  const claim = await db.rpc('claim_tracking_scheduler', { holder })
  if (claim.error) throw new Error('Scheduler lease unavailable.')
  if (claim.data !== true) return 0
  try { return await run() }
  finally {
    const result = await db.rpc('release_tracking_scheduler', { holder })
    if (result.error) throw new Error('Scheduler lease release failed.')
  }
}
