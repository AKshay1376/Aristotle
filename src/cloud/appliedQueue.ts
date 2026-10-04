import type { AppliedResultRecord } from './mappers'
import { captureStorageScope, getStorageUserId, scopedKey } from './scope'

export const APPLIED_RESULTS_KEY = 'atreus_applied_results_v1'

export async function getAppliedQueue(): Promise<AppliedResultRecord[]> {
  const key = scopedKey(APPLIED_RESULTS_KEY)
  const raw = (await chrome.storage.local.get(key))[key]
  return Array.isArray(raw) ? raw as AppliedResultRecord[] : []
}

export async function queueAppliedResult(record: AppliedResultRecord): Promise<void> {
  if (!getStorageUserId()) return
  const scope = captureStorageScope()
  const key = scopedKey(APPLIED_RESULTS_KEY)
  const existing = await getAppliedQueue()
  scope.assertCurrent()
  if (!existing.some((item) => item.id === record.id)) await chrome.storage.local.set({ [key]: [...existing, record] })
}
