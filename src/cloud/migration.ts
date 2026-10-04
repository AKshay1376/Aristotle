import { PROJECTS_KEY, getProjects, parseProjects } from '../projects/storage'
import { SAVED_INSIGHTS_KEY, getSavedInsights, parseSavedInsights } from '../saved/storage'
import { captureStorageScope, getStorageUserId } from './scope'

export const MIGRATION_KEY = 'atreus_migration_decision_v1'

export async function guestDataCounts(): Promise<{ projects: number; insights: number }> {
  const values = await chrome.storage.local.get([PROJECTS_KEY, SAVED_INSIGHTS_KEY])
  return { projects: parseProjects(values[PROJECTS_KEY]).length, insights: parseSavedInsights(values[SAVED_INSIGHTS_KEY]).length }
}

export async function migrationDecision(userId: string): Promise<string | undefined> {
  return (await chrome.storage.local.get(`${MIGRATION_KEY}:${userId}`))[`${MIGRATION_KEY}:${userId}`]
}

export async function importGuestData(userId: string): Promise<void> {
  if (getStorageUserId() !== userId) throw new Error('Account changed during sync.')
  const scope = captureStorageScope()
  const values = await chrome.storage.local.get([PROJECTS_KEY, SAVED_INSIGHTS_KEY])
  const localProjects = await getProjects()
  const localInsights = await getSavedInsights()
  const projectMap = new Map(localProjects.map((item) => [item.id, item]))
  for (const item of parseProjects(values[PROJECTS_KEY])) {
    if (item.updatedAt > (projectMap.get(item.id)?.updatedAt ?? 0)) projectMap.set(item.id, item)
  }
  const insightMap = new Map(localInsights.map((item) => [item.id, item]))
  for (const item of parseSavedInsights(values[SAVED_INSIGHTS_KEY])) {
    if ((item.updatedAt ?? item.createdAt) > (insightMap.get(item.id)?.updatedAt ?? insightMap.get(item.id)?.createdAt ?? 0)) insightMap.set(item.id, item)
  }
  scope.assertCurrent()
  await chrome.storage.local.set({ [scope.key(PROJECTS_KEY)]: [...projectMap.values()],
    [scope.key(SAVED_INSIGHTS_KEY)]: [...insightMap.values()], [`${MIGRATION_KEY}:${userId}`]: 'imported' })
}

export async function skipGuestImport(userId: string): Promise<void> {
  await chrome.storage.local.set({ [`${MIGRATION_KEY}:${userId}`]: 'skipped' })
}
