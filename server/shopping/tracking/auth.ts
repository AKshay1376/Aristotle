import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { FileTrackingRepository } from './fileRepository'
import { SupabaseTrackingRepository } from './supabaseRepository'
import type { TrackingRepository } from './repository'
import { databaseFetch } from '../../databaseTransport'

export class TrackingAuthError extends Error {}
export interface TrackingCloudConfig { url: string; anonKey: string; serviceKey?: string }
export function trackingCloudConfig(env: NodeJS.ProcessEnv): TrackingCloudConfig | undefined {
  const url = env.VITE_SUPABASE_URL?.trim(), anonKey = env.VITE_SUPABASE_ANON_KEY?.trim()
  if (!url || !anonKey) return undefined
  try { if (new URL(url).protocol !== 'https:') return undefined } catch { return undefined }
  return { url, anonKey, ...(env.SUPABASE_SERVICE_ROLE_KEY?.trim() ? { serviceKey: env.SUPABASE_SERVICE_ROLE_KEY.trim() } : {}) }
}
export const guestRepository = new FileTrackingRepository()

export async function trackingContext(authorization: string | undefined, config?: TrackingCloudConfig):
  Promise<{ ownerId: string; repository: TrackingRepository }> {
  if (!authorization) return { ownerId: 'guest', repository: guestRepository }
  const token = /^Bearer ([^\s]+)$/.exec(authorization)?.[1]
  if (!token || token.length > 8192 || !config) throw new TrackingAuthError('Sign in again to manage cloud price tracking.')
  const db = createClient(config.url, config.anonKey, {
    global: { fetch: databaseFetch, headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  const { data, error } = await db.auth.getUser(token)
  if (error || !data.user?.id) throw new TrackingAuthError('Your session expired. Sign in again.')
  return { ownerId: data.user.id, repository: new SupabaseTrackingRepository(db) }
}

export function serviceRepository(config: TrackingCloudConfig): { db: SupabaseClient; repository: TrackingRepository } | undefined {
  if (!config.serviceKey) return undefined
  const db = createClient(config.url, config.serviceKey, {
    global: { fetch: databaseFetch },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  return { db, repository: new SupabaseTrackingRepository(db) }
}
