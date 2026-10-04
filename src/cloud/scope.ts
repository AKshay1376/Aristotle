let userId: string | undefined
let revision = 0
const listeners = new Set<() => void>()

export function getStorageUserId(): string | undefined { return userId }
export function scopedKey(base: string): string { return userId ? `${base}:${userId}` : base }
export function captureStorageScope() {
  const owner = userId
  const version = revision
  return {
    key: (base: string) => owner ? `${base}:${owner}` : base,
    isCurrent: () => version === revision,
    assertCurrent: () => { if (version !== revision) throw new Error('Account changed during this operation. Try again.') },
  }
}
export function setStorageUserId(next?: string): void {
  if (userId === next) return
  userId = next
  revision++
  for (const listener of listeners) listener()
}
export function onStorageScopeChange(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}
