import { removeProjectFromAllInsights } from '../saved/storage'
import type { AristotleProject, ProjectFields } from './types'
import { captureStorageScope, scopedKey } from '../cloud/scope'
import { recordDeletion } from '../cloud/tombstones'

export const PROJECTS_KEY = 'atreus_projects_v1'

export class ProjectStorageError extends Error {
  constructor(public readonly code: 'unavailable' | 'read_failed' | 'write_failed' | 'delete_failed' | 'invalid', message: string) {
    super(message)
  }
}

const record = (value: unknown): value is Record<string, unknown> =>
  Boolean(value && typeof value === 'object' && !Array.isArray(value))

const clean = (value: unknown, max: number): string | undefined =>
  typeof value === 'string' && value.length <= max ? value.replace(/\s+/g, ' ').trim() : undefined

const cleanBlock = (value: unknown, max: number): string | undefined =>
  typeof value === 'string' && value.length <= max
    ? value.replace(/\r\n?/g, '\n').replace(/[^\S\n]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim() : undefined

function validateFields(value: unknown): ProjectFields | undefined {
  if (!record(value)) return undefined
  const name = clean(value.name, 120)
  const description = value.description === undefined ? undefined : cleanBlock(value.description, 1_000)
  const type = value.type === undefined ? undefined : clean(value.type, 100)
  const context = value.context === undefined ? undefined : cleanBlock(value.context, 5_000)
  if (!name || (value.description !== undefined && description === undefined) ||
    (value.type !== undefined && type === undefined) || (value.context !== undefined && context === undefined)) return undefined
  if (value.goals !== undefined && (!Array.isArray(value.goals) || value.goals.length > 30 ||
    value.goals.some((goal) => typeof goal !== 'string' || goal.length > 300))) return undefined
  const goals = value.goals === undefined ? undefined : [...new Set((value.goals as string[]).map((goal) => clean(goal, 300)).filter((goal): goal is string => Boolean(goal)))]
  return { name, ...(description ? { description } : {}), ...(type ? { type } : {}),
    ...(goals?.length ? { goals } : {}), ...(context ? { context } : {}) }
}

function parseProject(value: unknown): AristotleProject | undefined {
  if (!record(value)) return undefined
  const fields = validateFields(value)
  const id = clean(value.id, 100)
  if (!fields || !id || typeof value.createdAt !== 'number' || !Number.isFinite(value.createdAt) || value.createdAt <= 0 ||
    typeof value.updatedAt !== 'number' || !Number.isFinite(value.updatedAt) || value.updatedAt <= 0) return undefined
  return { ...fields, id, createdAt: value.createdAt, updatedAt: value.updatedAt }
}

export function parseProjects(value: unknown): AristotleProject[] {
  if (!Array.isArray(value)) return []
  const ids = new Set<string>()
  const projects: AristotleProject[] = []
  for (const raw of value) {
    const project = parseProject(raw)
    if (!project || ids.has(project.id)) continue
    ids.add(project.id)
    projects.push(project)
  }
  return projects
}

function localStorage(): chrome.storage.LocalStorageArea {
  if (typeof chrome === 'undefined' || !chrome.storage?.local) {
    throw new ProjectStorageError('unavailable', 'Chrome local storage is unavailable for Projects.')
  }
  return chrome.storage.local
}

export async function getProjects(): Promise<AristotleProject[]> {
  const scope = captureStorageScope()
  const key = scopedKey(PROJECTS_KEY)
  try {
    const raw = (await localStorage().get(key))[key]
    scope.assertCurrent()
    return parseProjects(raw)
  }
  catch (error) {
    if (error instanceof ProjectStorageError) throw error
    throw new ProjectStorageError('read_failed', 'Could not load Projects from Chrome storage.')
  }
}

export async function getProjectById(id: string): Promise<AristotleProject | undefined> {
  return (await getProjects()).find((project) => project.id === id)
}

let writeQueue: Promise<unknown> = Promise.resolve()
function serialized<T>(work: (scope: ReturnType<typeof captureStorageScope>) => Promise<T>): Promise<T> {
  const scope = captureStorageScope()
  const run = async () => { scope.assertCurrent(); return work(scope) }
  const result = writeQueue.then(run, run)
  writeQueue = result.then(() => undefined, () => undefined)
  return result
}

async function write(projects: AristotleProject[], operation: 'write_failed' | 'delete_failed', scope: ReturnType<typeof captureStorageScope>): Promise<void> {
  try { scope.assertCurrent(); await localStorage().set({ [scope.key(PROJECTS_KEY)]: projects }) }
  catch { throw new ProjectStorageError(operation, 'Could not save Projects to Chrome storage.') }
}

export function createProject(fields: ProjectFields): Promise<AristotleProject> {
  return serialized(async (scope) => {
    const valid = validateFields(fields)
    if (!valid) throw new ProjectStorageError('invalid', 'Enter a project name and check the optional fields.')
    const now = Date.now()
    const project: AristotleProject = { ...valid, id: crypto.randomUUID(), createdAt: now, updatedAt: now }
    await write([project, ...await getProjects()], 'write_failed', scope)
    return project
  })
}

export function updateProject(id: string, fields: ProjectFields): Promise<AristotleProject | undefined> {
  return serialized(async (scope) => {
    const valid = validateFields(fields)
    if (!valid) throw new ProjectStorageError('invalid', 'Enter a project name and check the optional fields.')
    const current = await getProjects()
    const index = current.findIndex((project) => project.id === id)
    if (index < 0) return undefined
    const project: AristotleProject = { ...valid, id, createdAt: current[index].createdAt, updatedAt: Date.now() }
    const next = [...current]
    next[index] = project
    await write(next, 'write_failed', scope)
    return project
  })
}

export function deleteProject(id: string): Promise<boolean> {
  return serialized(async (scope) => {
    const current = await getProjects()
    if (!current.some((project) => project.id === id)) return false
    scope.assertCurrent(); await removeProjectFromAllInsights(id)
    scope.assertCurrent(); await recordDeletion('projects', id)
    await write(current.filter((project) => project.id !== id), 'delete_failed', scope)
    return true
  })
}
