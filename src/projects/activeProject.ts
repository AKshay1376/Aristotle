import { captureStorageScope } from '../cloud/scope'
import type { AristotleProject } from './types'

export const ACTIVE_PROJECT_KEY = 'atreus_active_project_v1'
export function resolveActiveProject(id: unknown, projects: AristotleProject[]) {
  return typeof id === 'string' ? projects.find((project) => project.id === id) : undefined
}
export function defaultApplyProject(project: AristotleProject | undefined, chooseAnother = false) {
  return chooseAnother ? undefined : project
}
export async function readActiveProjectId(): Promise<string | undefined> {
  if (typeof chrome === 'undefined' || !chrome.storage?.local) throw new Error('Chrome Project context storage is unavailable.')
  const scope = captureStorageScope()
  const value = (await chrome.storage.local.get(scope.key(ACTIVE_PROJECT_KEY)))[scope.key(ACTIVE_PROJECT_KEY)]
  scope.assertCurrent()
  return typeof value === 'string' && value.length <= 100 ? value : undefined
}
let writes: Promise<unknown> = Promise.resolve()
export function persistActiveProjectId(id?: string): Promise<void> {
  const scope = captureStorageScope()
  const work = async () => {
    scope.assertCurrent()
    if (typeof chrome === 'undefined' || !chrome.storage?.local) throw new Error('Chrome Project context storage is unavailable.')
    await chrome.storage.local.set({ [scope.key(ACTIVE_PROJECT_KEY)]: id ?? null })
    scope.assertCurrent()
  }
  const result = writes.then(work, work)
  writes = result.catch(() => undefined)
  return result
}
