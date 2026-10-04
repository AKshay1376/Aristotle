import type { SavedInsight, SavedInsightDraft, SavedSource, SavedTimestamp } from './types'
import { captureStorageScope, scopedKey } from '../cloud/scope'
import { recordDeletion } from '../cloud/tombstones'
import { getXPostId } from '../x/identity'
import { normalizeProductUrl } from '../shopping/identity'

export const SAVED_INSIGHTS_KEY = 'atreus_saved_insights_v1'

export class SavedStorageError extends Error {
  constructor(public readonly code: 'unavailable' | 'read_failed' | 'write_failed' | 'remove_failed', message: string) {
    super(message)
  }
}

const record = (value: unknown): value is Record<string, unknown> =>
  Boolean(value && typeof value === 'object' && !Array.isArray(value))

const clean = (value: unknown, max: number): string | undefined =>
  typeof value === 'string' && value.length <= max ? value.replace(/\s+/g, ' ').trim() : undefined

function validUrl(value: string): boolean {
  try { return ['http:', 'https:'].includes(new URL(value).protocol) } catch { return false }
}

function parseSource(value: unknown): SavedSource | undefined {
  if (!record(value) || (value.type !== 'youtube' && value.type !== 'article' && value.type !== 'webpage' && value.type !== 'x' && value.type !== 'product')) return undefined
  const title = clean(value.title, 500)
  const url = clean(value.url, 2_048)
  if (!title || !url || !validUrl(url)) return undefined
  const videoId = value.videoId === undefined ? undefined : clean(value.videoId, 20)
  const channel = value.channel === undefined ? undefined : clean(value.channel, 300)
  const productId = value.productId === undefined ? undefined : clean(value.productId, 2_500)
  const heading = value.heading === undefined ? undefined : clean(value.heading,250)
  const anchorId = value.anchorId === undefined ? undefined : clean(value.anchorId,250)
  const postId = value.postId === undefined ? undefined : clean(value.postId,25)
  const capturedAt = value.capturedAt
  if ((value.heading !== undefined && !heading) || (value.anchorId !== undefined && !anchorId) ||
    (value.postId !== undefined && (!postId || !/^\d{5,25}$/.test(postId))) ||
    (capturedAt !== undefined && (typeof capturedAt !== 'number' || !Number.isFinite(capturedAt) || capturedAt <= 0))) return undefined
  if (value.type === 'youtube' && (!videoId || !/^[\w-]{11}$/.test(videoId))) return undefined
  if (value.type === 'x' && !getXPostId(url)) return undefined
  if (value.type === 'product' && (!productId || !productId.startsWith('product:'))) return undefined
  if (value.channel !== undefined && channel === undefined) return undefined
  return { type: value.type, title, url, ...(videoId ? { videoId } : {}), ...(channel ? { channel } : {}),
    ...(productId ? { productId } : {}), ...(heading ? { heading } : {}), ...(anchorId ? { anchorId } : {}),
    ...(postId ? { postId } : {}), ...(typeof capturedAt === 'number' ? { capturedAt } : {}) }
}

function parseTimestamp(value: unknown): SavedTimestamp | undefined {
  if (!record(value) || typeof value.seconds !== 'number' || !Number.isFinite(value.seconds) || value.seconds < 0) return undefined
  const label = clean(value.label, 30)
  return label ? { seconds: value.seconds, label } : undefined
}

function parseDraft(value: unknown): SavedInsightDraft | undefined {
  if (!record(value) || (value.origin !== 'analysis' && value.origin !== 'chat' && value.origin !== 'page')) return undefined
  const title = clean(value.title, 500)
  const content = clean(value.content, 20_000)
  const source = parseSource(value.source)
  const timestamp = value.timestamp === undefined ? undefined : parseTimestamp(value.timestamp)
  const projectIds = value.projectIds === undefined ? undefined : parseProjectIds(value.projectIds)
  if (!title || !content || !source || (value.timestamp !== undefined && !timestamp) ||
    (value.projectIds !== undefined && !projectIds)) return undefined
  return { title, content, source, origin: value.origin, ...(timestamp ? { timestamp } : {}),
    ...(projectIds?.length ? { projectIds } : {}) }
}

function parseProjectIds(value: unknown): string[] | undefined {
  if (!Array.isArray(value) || value.length > 100 || value.some((id) => typeof id !== 'string' || !id.trim() || id.length > 100)) return undefined
  return [...new Set(value.map((id: string) => id.trim()))]
}

function parseInsight(value: unknown): SavedInsight | undefined {
  if (!record(value)) return undefined
  const draft = parseDraft(value)
  const id = clean(value.id, 100)
  if (!draft || !id || typeof value.createdAt !== 'number' || !Number.isFinite(value.createdAt) || value.createdAt <= 0) return undefined
  const updatedAt = typeof value.updatedAt === 'number' && Number.isFinite(value.updatedAt) && value.updatedAt > 0
    ? value.updatedAt : value.createdAt
  return { ...draft, id, createdAt: value.createdAt, updatedAt }
}

export function parseSavedInsights(value: unknown): SavedInsight[] {
  if (!Array.isArray(value)) return []
  const ids = new Set<string>()
  const fingerprints = new Set<string>()
  const output: SavedInsight[] = []
  for (const raw of value) {
    const item = parseInsight(raw)
    if (!item) continue
    const fingerprint = insightFingerprint(item)
    if (ids.has(item.id) || fingerprints.has(fingerprint)) continue
    ids.add(item.id)
    fingerprints.add(fingerprint)
    output.push(item)
  }
  return output
}

function sourceIdentity(source: SavedSource): string {
  if (source.type === 'youtube' && source.videoId) return `youtube:${source.videoId}`
  if (source.type === 'x') return `x:${getXPostId(source.url)}`
  if (source.type === 'product') return source.productId || `product:${normalizeProductUrl(source.url)}`
  const url = new URL(source.url)
  url.hash = ''
  return `page:${url.href}`
}

export function insightFingerprint(draft: SavedInsightDraft): string {
  const source = sourceIdentity(draft.source)
  if (draft.origin === 'page') return `source|${source}`
  const content = draft.content.replace(/\s+/g, ' ').trim().toLocaleLowerCase()
  const timestamp = draft.timestamp ? Math.floor(draft.timestamp.seconds) : ''
  return `insight|${source}|${timestamp}|${content}`
}

export function isInsightSaved(draft: SavedInsightDraft, insights: SavedInsight[]): boolean {
  const fingerprint = insightFingerprint(draft)
  return insights.some((item) => insightFingerprint(item) === fingerprint)
}

function localStorage(): chrome.storage.LocalStorageArea {
  if (typeof chrome === 'undefined' || !chrome.storage?.local) {
    throw new SavedStorageError('unavailable', 'Chrome local storage is unavailable.')
  }
  return chrome.storage.local
}

export async function getSavedInsights(): Promise<SavedInsight[]> {
  const scope = captureStorageScope()
  let raw: unknown
  const key = scopedKey(SAVED_INSIGHTS_KEY)
  try { raw = (await localStorage().get(key))[key] }
  catch (error) {
    if (error instanceof SavedStorageError) throw error
    throw new SavedStorageError('read_failed', 'Could not load saved insights from Chrome storage.')
  }
  scope.assertCurrent()
  return parseSavedInsights(raw)
}

let writeQueue: Promise<unknown> = Promise.resolve()
function serialized<T>(work: (scope: ReturnType<typeof captureStorageScope>) => Promise<T>): Promise<T> {
  const scope = captureStorageScope()
  const run = async () => { scope.assertCurrent(); return work(scope) }
  const result = writeQueue.then(run, run)
  writeQueue = result.then(() => undefined, () => undefined)
  return result
}

export function saveInsight(draft: SavedInsightDraft): Promise<{ item: SavedInsight; created: boolean }> {
  return serialized(async (scope) => {
    const valid = parseDraft(draft)
    if (!valid) throw new SavedStorageError('write_failed', 'This insight cannot be saved.')
    const current = await getSavedInsights()
    const fingerprint = insightFingerprint(valid)
    const existing = current.find((item) => insightFingerprint(item) === fingerprint)
    if (existing) return { item: existing, created: false }
    const now = Date.now()
    const item: SavedInsight = { ...valid, id: crypto.randomUUID(), createdAt: now, updatedAt: now }
    try { scope.assertCurrent(); await localStorage().set({ [scope.key(SAVED_INSIGHTS_KEY)]: [item, ...current] }) }
    catch (error) {
      if (error instanceof SavedStorageError) throw error
      throw new SavedStorageError('write_failed', 'Could not save this insight to Chrome storage.')
    }
    return { item, created: true }
  })
}

export function removeInsight(id: string): Promise<boolean> {
  return serialized(async (scope) => {
    const current = await getSavedInsights()
    const remaining = current.filter((item) => item.id !== id)
    if (remaining.length === current.length) return false
    try {
      scope.assertCurrent(); await recordDeletion('insights', id)
      scope.assertCurrent(); await localStorage().set({ [scope.key(SAVED_INSIGHTS_KEY)]: remaining })
    }
    catch (error) {
      if (error instanceof SavedStorageError) throw error
      throw new SavedStorageError('remove_failed', 'Could not remove this saved insight.')
    }
    return true
  })
}

export function updateInsightProjects(id: string, projectIds: string[]): Promise<SavedInsight | undefined> {
  return serialized(async (scope) => {
    const validIds = parseProjectIds(projectIds)
    if (!validIds) throw new SavedStorageError('write_failed', 'Invalid project selection.')
    const current = await getSavedInsights()
    const index = current.findIndex((item) => item.id === id)
    if (index < 0) return undefined
    const updated: SavedInsight = { ...current[index], updatedAt: Date.now(), ...(validIds.length ? { projectIds: validIds } : {}) }
    if (!validIds.length) delete updated.projectIds
    const next = [...current]
    next[index] = updated
    try { scope.assertCurrent(); await localStorage().set({ [scope.key(SAVED_INSIGHTS_KEY)]: next }) }
    catch { throw new SavedStorageError('write_failed', 'Could not update this insight’s projects.') }
    return updated
  })
}

export function setInsightProjectMembership(id: string, projectId: string, included: boolean): Promise<SavedInsight | undefined> {
  return serialized(async (scope) => {
    if (!projectId.trim() || projectId.length > 100) throw new SavedStorageError('write_failed', 'Invalid project selection.')
    const current = await getSavedInsights()
    const index = current.findIndex((item) => item.id === id)
    if (index < 0) return undefined
    const ids = new Set(current[index].projectIds ?? [])
    if (included) ids.add(projectId)
    else ids.delete(projectId)
    const updated: SavedInsight = { ...current[index], updatedAt: Date.now(), ...(ids.size ? { projectIds: [...ids] } : {}) }
    if (!ids.size) delete updated.projectIds
    const next = [...current]
    next[index] = updated
    try { scope.assertCurrent(); await localStorage().set({ [scope.key(SAVED_INSIGHTS_KEY)]: next }) }
    catch { throw new SavedStorageError('write_failed', 'Could not update this insight’s projects.') }
    return updated
  })
}

export function removeProjectFromAllInsights(projectId: string): Promise<number> {
  return serialized(async (scope) => {
    const current = await getSavedInsights()
    let changed = 0
    const next = current.map((item) => {
      if (!item.projectIds?.includes(projectId)) return item
      changed++
      const projectIds = item.projectIds.filter((id) => id !== projectId)
      const updated = { ...item, updatedAt: Date.now(), ...(projectIds.length ? { projectIds } : {}) }
      if (!projectIds.length) delete updated.projectIds
      return updated
    })
    if (changed) {
      try { scope.assertCurrent(); await localStorage().set({ [scope.key(SAVED_INSIGHTS_KEY)]: next }) }
      catch { throw new SavedStorageError('write_failed', 'Could not remove project links from saved insights.') }
    }
    return changed
  })
}
