import { LOCAL_BACKEND_URL } from '../config/backendConfig'

export type LocalServerStatus = 'unknown' | 'online' | 'offline' | 'checking'
let status: LocalServerStatus = 'unknown'
let revision = 0
let pending: Promise<boolean> | undefined
const listeners = new Set<() => void>()

const update = (next: LocalServerStatus) => {
  if (status === next) return
  status = next
  revision++
  listeners.forEach(listener => listener())
}

export const getLocalServerStatus = (): LocalServerStatus => status
export const subscribeLocalServerStatus = (listener: () => void): (() => void) => {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}
export const markLocalServerOnline = () => update('online')
export const markLocalServerOffline = () => update('offline')

// One explicit health request. No background polling or automatic paid request.
export function retryLocalServer(): Promise<boolean> {
  if (pending) return pending
  update('checking')
  const requestRevision = revision
  pending = fetch(`${LOCAL_BACKEND_URL}/health`, {
    credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(4_000),
  }).then(async response => {
    if (!response.ok) return false
    const value: unknown = await response.json()
    return Boolean(value && typeof value === 'object' && 'ok' in value && value.ok === true)
  }).catch(() => false).then(ok => {
    if (revision === requestRevision) update(ok ? 'online' : 'offline')
    return ok
  }).finally(() => { pending = undefined })
  return pending
}
