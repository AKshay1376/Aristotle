import { backendFetch } from '../../ai/backendTransport'
import { getCloudClient } from '../../cloud/client'
import type { AlertEvent, StartTrackingInput, TrackingRecord } from './types'

const base = '/api/tracking'
export class TrackingClientError extends Error {}

export async function trackingRequest<T>(action: string, body: unknown, userId?: string, signal?: AbortSignal): Promise<T> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (userId) {
    const client = getCloudClient()
    if (!client) throw new TrackingClientError('Cloud tracking is unavailable. Check Supabase configuration.')
    const { data, error } = await client.auth.getSession()
    if (error || !data.session || data.session.user.id !== userId) throw new TrackingClientError('Sign in again to manage cloud price tracking.')
    headers.Authorization = `Bearer ${data.session.access_token}`
  }
  let response: Response
  try {
    response = await backendFetch(`${base}/${action}`, { method: 'POST', headers, credentials: 'omit', redirect: 'error',
      body: JSON.stringify(body), signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(90_000)]) : AbortSignal.timeout(90_000) })
  } catch {
    throw new TrackingClientError(signal?.aborted ? 'Price tracking request was cancelled.' :
      'Price tracking server is offline. Cached history remains available.')
  }
  const payload = await response.json().catch(() => undefined) as { ok?: boolean; error?: { message?: string } } | undefined
  if (!response.ok || !payload?.ok) throw new TrackingClientError(payload?.error?.message || 'Price tracking request failed.')
  return payload as T
}

export const listTracking = (userId?: string) => trackingRequest<{ items: TrackingRecord[] }>('list', {}, userId)
export const startPriceTracking = (input: StartTrackingInput, userId?: string) =>
  trackingRequest<{ item: TrackingRecord }>('create', input, userId)
export const checkPriceNow = (id: string, userId?: string) =>
  trackingRequest<{ item: TrackingRecord }>('check', { id }, userId)
export const togglePriceTracking = (id: string, enabled: boolean, userId?: string) =>
  trackingRequest<{ item: TrackingRecord }>('toggle', { id, enabled }, userId)
export const deletePriceTracking = (id: string, userId?: string) =>
  trackingRequest<{ ok: true }>('delete', { id, deleteHistory: true }, userId)
export const pendingPriceAlerts = (userId?: string) =>
  trackingRequest<{ events: AlertEvent[] }>('events', {}, userId)
export const acknowledgePriceAlerts = (ids: string[], success: boolean, userId?: string) =>
  trackingRequest<{ changed: number }>('ack', { ids, success }, userId)
