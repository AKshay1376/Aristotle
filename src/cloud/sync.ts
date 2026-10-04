import type { SupabaseClient } from '@supabase/supabase-js'
import { PROJECTS_KEY, getProjects } from '../projects/storage'
import { SAVED_INSIGHTS_KEY, getSavedInsights } from '../saved/storage'
import type { AristotleProject } from '../projects/types'
import type { SavedInsight, SavedSource } from '../saved/types'
import { getCloudClient } from './client'
import { APPLIED_RESULTS_KEY, getAppliedQueue } from './appliedQueue'
import { captureStorageScope, getStorageUserId } from './scope'
import { DELETIONS_KEY, getDeletions, type Deletions } from './tombstones'
import { chooseVersion } from './reconcile'
import { appliedResultToRow, insightToRow, normalizedSourceUrl, projectToRow, rowTime, rowToInsight,
  rowToProject, rowToSource, sourceToRow, type AppliedResultRecord, type InsightRow, type ProjectRow,
  type RelationRow, type SourceRow } from './mappers'

export { APPLIED_RESULTS_KEY, queueAppliedResult } from './appliedQueue'
export { MIGRATION_KEY, guestDataCounts, migrationDecision, importGuestData, skipGuestImport } from './migration'
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

function ensure(error: { message: string } | null): void { if (error) throw new Error(error.message) }
function assertScope(userId: string): void { if (getStorageUserId() !== userId) throw new Error('Account changed during sync.') }

async function allRows<T>(client: SupabaseClient, table: string, userId: string): Promise<T[]> {
  const rows: T[] = []
  for (let start = 0; ; start += 500) {
    const response = await client.from(table).select('*').eq('user_id', userId).range(start, start + 499)
    ensure(response.error)
    const page = response.data as T[]
    rows.push(...page)
    if (page.length < 500) return rows
  }
}

async function upsert(client: SupabaseClient, table: string, rows: object | object[], onConflict?: string): Promise<void> {
  const response = await client.from(table).upsert(rows, onConflict ? { onConflict } : undefined)
  ensure(response.error)
}

/** One serialized pass. The caller reruns after a local change so in-flight edits are not lost. */
export async function syncCloud(userId: string, providedClient?: SupabaseClient): Promise<void> {
  const client = providedClient ?? getCloudClient()
  if (!client) throw new Error('Supabase is not configured.')
  const connection = client
  assertScope(userId)
  const scope = captureStorageScope()
  await upsert(client, 'profiles', { id: userId })
  scope.assertCurrent()
  const [localProjects, localInsights, deletions, remoteProjects, remoteSources, remoteInsights, remoteRelations] = await Promise.all([
    getProjects(), getSavedInsights(), getDeletions(), allRows<ProjectRow>(client, 'projects', userId),
    allRows<SourceRow>(client, 'sources', userId), allRows<InsightRow>(client, 'saved_insights', userId),
    allRows<RelationRow>(client, 'project_insights', userId),
  ])
  assertScope(userId)
  const projectRows = new Map(remoteProjects.map((row) => [row.id, row]))
  const localProjectRows = new Map(localProjects.map((project) => [project.id, project]))
  const nextProjects = new Map<string, AristotleProject>()
  const projectIds = new Set([...projectRows.keys(), ...localProjects.map((item) => item.id), ...Object.keys(deletions.projects)])
  for (const id of projectIds) {
    const local = localProjectRows.get(id)
    const remote = projectRows.get(id)
    const deletedAt = deletions.projects[id] ?? 0
    const remoteAt = rowTime(remote?.updated_at ?? null)
    const localAt = local?.updatedAt ?? 0
    const choice = chooseVersion(localAt, remoteAt, deletedAt, Boolean(local), Boolean(remote))
    if (choice === 'deleted') {
      if (remote) await upsert(client, 'projects', { ...remote, updated_at: new Date(deletedAt).toISOString(), deleted_at: new Date(deletedAt).toISOString() })
      continue
    }
    if (choice === 'remote' && remote) {
      if (!remote.deleted_at) nextProjects.set(id, rowToProject(remote))
      if (remote.deleted_at) deletions.projects[id] = remoteAt
    } else if (choice === 'local' && local) {
      nextProjects.set(id, local)
      if (uuid.test(id)) await upsert(client, 'projects', projectToRow(local, userId))
    }
  }
  assertScope(userId)

  const sourceRows = new Map(remoteSources.map((row) => [row.normalized_url, row]))
  const sourceById = new Map(remoteSources.map((row) => [row.id, row]))
  async function ensureSource(source: SavedSource): Promise<string> {
    const normalized = normalizedSourceUrl(source)
    const existing = sourceRows.get(normalized)
    if (existing) return existing.id
    const proposed = sourceToRow(source, userId, crypto.randomUUID())
    const response = await connection.from('sources').insert(proposed).select('id').single()
    let id: string
    if (response.error?.code === '23505') {
      const lookup = await connection.from('sources').select('id').eq('user_id', userId).eq('normalized_url', normalized).single()
      ensure(lookup.error)
      id = (lookup.data as { id: string }).id
    } else {
      ensure(response.error)
      id = (response.data as { id: string }).id
    }
    sourceRows.set(normalized, { ...proposed, id })
    sourceById.set(id, { ...proposed, id })
    return id
  }

  const insightRows = new Map(remoteInsights.map((row) => [row.id, row]))
  const localById = new Map(localInsights.map((item) => [item.id, item]))
  const nextInsights = new Map<string, SavedInsight>()
  const insightOrigins = new Map<string, 'local' | 'remote'>()
  const insightIds = new Set([...insightRows.keys(), ...localById.keys(), ...Object.keys(deletions.insights)])
  for (const id of insightIds) {
    const local = localById.get(id)
    const remote = insightRows.get(id)
    const deletedAt = deletions.insights[id] ?? 0
    const remoteAt = rowTime(remote?.updated_at ?? null)
    const localAt = local?.updatedAt ?? local?.createdAt ?? 0
    const choice = chooseVersion(localAt, remoteAt, deletedAt, Boolean(local), Boolean(remote))
    if (choice === 'deleted') {
      if (remote) await upsert(client, 'saved_insights', { ...remote, updated_at: new Date(deletedAt).toISOString(), deleted_at: new Date(deletedAt).toISOString() })
      continue
    }
    if (choice === 'remote' && remote) {
      if (remote.deleted_at) { deletions.insights[id] = remoteAt; continue }
      const source = sourceById.get(remote.source_id)
      if (source) {
        nextInsights.set(id, rowToInsight(remote, rowToSource(source), []))
        insightOrigins.set(id, 'remote')
      }
    } else if (choice === 'local' && local) {
      nextInsights.set(id, { ...local })
      insightOrigins.set(id, 'local')
      if (uuid.test(id)) {
        const sourceId = await ensureSource(local.source)
        await upsert(client, 'saved_insights', insightToRow(local, userId, sourceId))
      }
    }
  }

  const relationByKey = new Map(remoteRelations.map((row) => [`${row.insight_id}:${row.project_id}`, row]))
  const relationsByInsight = new Map<string, RelationRow[]>()
  for (const relation of remoteRelations) {
    const related = relationsByInsight.get(relation.insight_id) ?? []
    related.push(relation)
    relationsByInsight.set(relation.insight_id, related)
  }
  for (const [insightId, insight] of nextInsights) {
    const local = localById.get(insightId)
    const projects = new Set<string>()
    const candidates = new Set([...(local?.projectIds ?? []), ...(relationsByInsight.get(insightId) ?? []).map((row) => row.project_id)])
    for (const projectId of candidates) {
      if (!nextProjects.has(projectId)) continue
      const relation = relationByKey.get(`${insightId}:${projectId}`)
      const localHas = Boolean(local?.projectIds?.includes(projectId))
      const remoteHas = Boolean(relation && !relation.deleted_at)
      const localAt = local?.updatedAt ?? local?.createdAt ?? 0
      const remoteAt = rowTime(relation?.updated_at ?? null)
      const useLocal = Boolean(local && (localAt > remoteAt || (!relation && insightOrigins.get(insightId) === 'local')))
      const active = useLocal ? localHas : remoteHas
      if (active) projects.add(projectId)
      if (useLocal && localHas !== remoteHas && uuid.test(insightId) && uuid.test(projectId)) {
        const at = new Date(localAt).toISOString()
        await upsert(client, 'project_insights', { project_id: projectId, insight_id: insightId, user_id: userId,
          updated_at: at, deleted_at: localHas ? null : at }, 'project_id,insight_id')
      }
    }
    insight.projectIds = [...projects]
    if (!projects.size) delete insight.projectIds
  }

  const queued = await getAppliedQueue()
  scope.assertCurrent()
  const remaining: AppliedResultRecord[] = []
  for (const record of queued) {
    if (!nextProjects.has(record.projectId) || !uuid.test(record.id)) continue
    try {
      const source: SavedSource = { type: record.source.type === 'youtube' ? 'youtube' :
        record.source.type === 'article' ? 'article' : record.source.type === 'x' ? 'x' :
          record.source.type === 'product' ? 'product' : 'webpage', title: record.source.title,
        url: record.source.url, ...(record.source.videoId ? { videoId: record.source.videoId } : {}),
        ...(record.source.type === 'product' ? { productId: record.source.sourceId } : {}) }
      const sourceId = await ensureSource(source)
      await upsert(client, 'applied_results', appliedResultToRow(record, userId, sourceId))
    } catch { remaining.push(record) }
  }
  assertScope(userId)
  // Keep edits made while network requests were in flight, then schedule another pass.
  const [latestProjects, latestInsights, latestDeletions] = await Promise.all([getProjects(), getSavedInsights(), getDeletions()])
  scope.assertCurrent()
  for (const project of latestProjects) {
    const old = nextProjects.get(project.id)
    if ((!old || project.updatedAt > old.updatedAt) && project.updatedAt > (latestDeletions.projects[project.id] ?? 0)) nextProjects.set(project.id, project)
  }
  for (const insight of latestInsights) {
    const old = nextInsights.get(insight.id)
    if ((!old || (insight.updatedAt ?? insight.createdAt) > (old.updatedAt ?? old.createdAt)) &&
      (insight.updatedAt ?? insight.createdAt) > (latestDeletions.insights[insight.id] ?? 0)) nextInsights.set(insight.id, insight)
  }
  for (const [id, at] of Object.entries(latestDeletions.projects)) {
    if (at > (deletions.projects[id] ?? 0)) deletions.projects[id] = at
    if (at >= (nextProjects.get(id)?.updatedAt ?? 0)) nextProjects.delete(id)
  }
  for (const [id, at] of Object.entries(latestDeletions.insights)) {
    if (at > (deletions.insights[id] ?? 0)) deletions.insights[id] = at
    if (at >= (nextInsights.get(id)?.updatedAt ?? nextInsights.get(id)?.createdAt ?? 0)) nextInsights.delete(id)
  }
  const next = {
    [scope.key(PROJECTS_KEY)]: [...nextProjects.values()].sort((a, b) => b.updatedAt - a.updatedAt),
    [scope.key(SAVED_INSIGHTS_KEY)]: [...nextInsights.values()].sort((a, b) => b.createdAt - a.createdAt),
    [scope.key(DELETIONS_KEY)]: deletions satisfies Deletions,
    [scope.key(APPLIED_RESULTS_KEY)]: remaining,
  }
  const previous = await chrome.storage.local.get(Object.keys(next))
  scope.assertCurrent()
  const changed = Object.fromEntries(Object.entries(next).filter(([key, value]) =>
    JSON.stringify(value) !== JSON.stringify(previous[key])))
  if (Object.keys(changed).length) await chrome.storage.local.set(changed)
  if (remaining.length) throw new Error('Some applied results could not be synced.')
}
