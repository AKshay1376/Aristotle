import { backendFetch } from '../ai/backendTransport'
import { getCloudClient } from '../cloud/client'
import { captureStorageScope, getStorageUserId } from '../cloud/scope'
import { aiRequestHeaders } from '../ai/preferenceStore'
import type { MemoryAnswer, MemoryHit, MemorySearchInput } from './types'

const base = '/api/memory'
export class MemoryClientError extends Error {}

async function request<T>(path: string, body: unknown, signal?: AbortSignal): Promise<T> {
  const client = getCloudClient()
  if (!client || !getStorageUserId()) throw new MemoryClientError('Sign in to search your saved knowledge.')
  const scope = captureStorageScope()
  const { data, error } = await client.auth.getSession()
  scope.assertCurrent()
  if (error || !data.session || data.session.user.id !== getStorageUserId()) throw new MemoryClientError('Your session expired. Sign in again.')
  if (!navigator.onLine) throw new MemoryClientError('Memory search unavailable offline.')
  let response: Response
  try {
    response = await backendFetch(`${base}/${path}`, { method: 'POST', credentials: 'omit', redirect: 'error',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session.access_token}`,
        ...(path === 'ask' ? await aiRequestHeaders() : {}) },
      body: JSON.stringify(body), signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(150_000)]) : AbortSignal.timeout(150_000) })
  } catch {
    if (signal?.aborted) throw new MemoryClientError('Memory request was cancelled.')
    throw new MemoryClientError('Memory search unavailable. Check the server connection.')
  }
  const payload = await response.json().catch(() => undefined) as { ok?: boolean; error?: { message?: string } } | undefined
  scope.assertCurrent()
  if (!response.ok || !payload?.ok) throw new MemoryClientError(payload?.error?.message || 'Memory request failed.')
  return payload as T
}

export async function requestMemoryIndex(): Promise<{ indexed: number; remaining: number; removed: number }> {
  const response = await request<{ result: { indexed: number; remaining: number; removed: number } }>('index', {})
  return response.result
}
export async function searchMemory(input: MemorySearchInput, signal: AbortSignal): Promise<MemoryHit[]> {
  const response = await request<{ hits: MemoryHit[] }>('search', input, signal)
  return response.hits
}
export async function askSavedMemory(input: MemorySearchInput, signal: AbortSignal): Promise<MemoryAnswer> {
  const response = await request<{ answer: MemoryAnswer }>('ask', input, signal)
  return response.answer
}
