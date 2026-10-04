import type { Session, SupabaseClient } from '@supabase/supabase-js'
import { getStorageUserId, setStorageUserId } from './scope'

export function applyAuthSession(session: Session | null): string | undefined {
  const userId = session?.user.id
  setStorageUserId(userId)
  return userId
}

export async function restoreAuthSession(client: SupabaseClient): Promise<Session | null> {
  const { data, error } = await client.auth.getSession()
  if (error) throw error
  applyAuthSession(data.session)
  return data.session
}

export async function authenticate(client: SupabaseClient, email: string, password: string,
  register: boolean): Promise<{ session: Session | null; message: string }> {
  const response = register ? await client.auth.signUp({ email, password }) :
    await client.auth.signInWithPassword({ email, password })
  if (response.error) return { session: null, message: response.error.message }
  return { session: response.data.session,
    message: register && !response.data.session ? 'Check your email to confirm your account.' : '' }
}

export async function endAuthSession(client: SupabaseClient): Promise<void> {
  const owner = getStorageUserId()
  const { error } = await client.auth.signOut()
  if (error) throw error
  if (getStorageUserId() && getStorageUserId() !== owner) return
  applyAuthSession(null)
}
