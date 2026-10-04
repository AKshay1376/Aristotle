import { captureStorageScope, scopedKey } from './scope'

export const DELETIONS_KEY = 'atreus_deleted_v1'
export type Deletions = { projects: Record<string, number>; insights: Record<string, number> }
const empty = (): Deletions => ({ projects: {}, insights: {} })

export async function getDeletions(): Promise<Deletions> {
  const key = scopedKey(DELETIONS_KEY)
  const value = (await chrome.storage.local.get(key))[key] as Partial<Deletions> | undefined
  return { projects: value?.projects ?? {}, insights: value?.insights ?? {} }
}

export async function recordDeletion(kind: keyof Deletions, id: string): Promise<void> {
  if (!id) return
  const scope = captureStorageScope()
  const value = await getDeletions().catch(empty)
  scope.assertCurrent()
  value[kind][id] = Date.now()
  await chrome.storage.local.set({ [scope.key(DELETIONS_KEY)]: value })
}
