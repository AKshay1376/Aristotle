import type { VideoProgress } from './analysis'

const active = new Map<string, { progress: VideoProgress; updatedAt: number }>()

export function recordVideoProgress(id: string, progress: VideoProgress): void {
  if (active.size > 100) {
    const oldest = [...active].sort((a, b) => a[1].updatedAt - b[1].updatedAt)[0]?.[0]
    if (oldest) active.delete(oldest)
  }
  active.set(id, { progress, updatedAt: Date.now() })
}

export function readVideoProgress(id: string): VideoProgress | undefined {
  const item = active.get(id)
  if (!item || Date.now() - item.updatedAt > 60_000) { active.delete(id); return undefined }
  return item.progress
}

export function clearVideoProgress(id: string): void { active.delete(id) }
