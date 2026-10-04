import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { fetchWithoutRedirects } from '../security/fetch'

const url = import.meta.env.VITE_SUPABASE_URL?.trim()
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim()
let client: SupabaseClient | undefined

export function cloudConfigured(): boolean { return Boolean(url && anonKey) }

export function getCloudClient(): SupabaseClient | undefined {
  if (!cloudConfigured()) return undefined
  if (!client) {
    client = createClient(url!, anonKey!, {
      global: { fetch: fetchWithoutRedirects },
      auth: {
        storageKey: 'atreus_supabase_auth_v1',
        storage: {
          async getItem(key) { return (await chrome.storage.local.get(key))[key] ?? null },
          async setItem(key, value) { await chrome.storage.local.set({ [key]: value }) },
          async removeItem(key) { await chrome.storage.local.remove(key) },
        },
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
      },
    })
  }
  return client
}
