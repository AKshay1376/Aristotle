import type { ProductSearchProvider } from '../providers/types'
import { trackingContext, type TrackingCloudConfig } from './auth'
import { handleTrackingAction, TrackingRequestError } from './api'
import { runDueChecks } from './scheduler'
import { safeDiagnostic } from '../../debug'

const runningDueChecks = new Set<string>()

export async function handleTrackingRequest(path: string, raw: unknown, authorization: string | undefined,
  cloud: TrackingCloudConfig | undefined, shoppingProvider: ProductSearchProvider | undefined,
  signal: AbortSignal): Promise<{ status: number; payload: unknown }> {
  const context = await trackingContext(authorization, cloud)
  if (process.env.NODE_ENV === 'production' && path === '/api/tracking/due') {
    // Hosted worker owns scheduled execution; Chrome only requests account-scoped manual checks.
    return { status: 202, payload: { ok: true, scheduled: false } }
  }
  if (path !== '/api/tracking/due') {
    const result = await handleTrackingAction(path, raw, context.ownerId, context.repository, shoppingProvider, signal)
    return { status: result.status, payload: result.payload }
  }

  // A Chrome MV3 worker cannot wait for several provider searches in one fetch.
  // The server accepts the job and owns its lifetime.
  if (!raw || typeof raw !== 'object' || Array.isArray(raw))
    throw new TrackingRequestError(400, 'Tracking request must contain an object.')
  const scheduled = !runningDueChecks.has(context.ownerId)
  if (scheduled) {
    runningDueChecks.add(context.ownerId)
    void runDueChecks(context.ownerId, context.repository, shoppingProvider, AbortSignal.timeout(120_000))
      .catch((error: unknown) => console.error('[Aristotle tracking] Due check failed:',
        safeDiagnostic(error, '')))
      .finally(() => runningDueChecks.delete(context.ownerId))
  }
  return { status: 202, payload: { ok: true, scheduled } }
}
