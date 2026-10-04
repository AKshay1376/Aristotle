import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { MemoryConfig } from './config'
import { databaseFetch } from '../databaseTransport'

export class MemoryAuthError extends Error {}

export async function authenticateMemory(token: string | undefined, config: MemoryConfig): Promise<{ userId: string; db: SupabaseClient }> {
  if (!token || token.length > 8192) throw new MemoryAuthError('Sign in to search your saved knowledge.')
  const db = createClient(config.supabaseUrl, config.supabaseAnonKey, {
    global: { fetch: databaseFetch, headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  const { data, error } = await db.auth.getUser(token)
  if (error || !data.user?.id) throw new MemoryAuthError('Your session expired. Sign in again.')
  return { userId: data.user.id, db }
}
