import type { AristotleProject } from '../projects/types'
import type { SavedInsight, SavedSource } from '../saved/types'
import type { AppliedContextResult, ApplySource } from '../apply/types'
import { getXPostId } from '../x/identity'
import { normalizeProductUrl } from '../shopping/identity'

export interface ProjectRow {
  id: string; user_id: string; name: string; description: string | null; type: string | null
  goals: string[]; context: string | null; created_at: string; updated_at: string; deleted_at: string | null
}
export interface SourceRow {
  id: string; user_id: string; normalized_url: string; type: SavedSource['type']; title: string
  url: string; video_id: string | null; channel: string | null
}
export interface InsightRow {
  id: string; user_id: string; source_id: string; title: string; content: string
  origin: SavedInsight['origin']; timestamp_seconds: number | null; timestamp_label: string | null
  created_at: string; updated_at: string; deleted_at: string | null
}
export interface RelationRow {
  project_id: string; insight_id: string; user_id: string; updated_at: string; deleted_at: string | null
}
export interface AppliedResultRecord {
  id: string; projectId: string; source: ApplySource; result: AppliedContextResult; createdAt: number
}

const iso = (ms: number): string => new Date(ms).toISOString()
export const rowTime = (value: string | null): number => value ? new Date(value).getTime() || 0 : 0

export function projectToRow(project: AristotleProject, userId: string, deletedAt?: number): ProjectRow {
  return { id: project.id, user_id: userId, name: project.name, description: project.description ?? null,
    type: project.type ?? null, goals: project.goals ?? [], context: project.context ?? null,
    created_at: iso(project.createdAt), updated_at: iso(deletedAt ?? project.updatedAt),
    deleted_at: deletedAt ? iso(deletedAt) : null }
}
export function rowToProject(row: ProjectRow): AristotleProject {
  return { id: row.id, name: row.name, ...(row.description ? { description: row.description } : {}),
    ...(row.type ? { type: row.type } : {}), ...(row.goals?.length ? { goals: row.goals } : {}),
    ...(row.context ? { context: row.context } : {}), createdAt: rowTime(row.created_at), updatedAt: rowTime(row.updated_at) }
}
export function normalizedSourceUrl(source: SavedSource): string {
  if (source.type === 'youtube' && source.videoId) return `youtube:${source.videoId}`
  if (source.type === 'x') return `x:${getXPostId(source.url)}`
  if (source.type === 'product') return source.productId || `product:${normalizeProductUrl(source.url)}`
  const url = new URL(source.url)
  url.hash = ''
  for (const key of [...url.searchParams.keys()]) if (/^(utm_|fbclid$|gclid$)/i.test(key)) url.searchParams.delete(key)
  return url.href
}
export function sourceToRow(source: SavedSource, userId: string, id: string): SourceRow {
  return { id, user_id: userId, normalized_url: normalizedSourceUrl(source), type: source.type,
    title: source.title, url: source.url, video_id: source.videoId ?? null, channel: source.channel ?? null }
}
export function rowToSource(row: SourceRow): SavedSource {
  return { type: row.type, title: row.title, url: row.url, ...(row.video_id ? { videoId: row.video_id } : {}),
    ...(row.channel ? { channel: row.channel } : {}),
    ...(row.type === 'product' ? { productId: row.normalized_url } : {}) }
}
export function insightToRow(insight: SavedInsight, userId: string, sourceId: string, deletedAt?: number): InsightRow {
  return { id: insight.id, user_id: userId, source_id: sourceId, title: insight.title, content: insight.content,
    origin: insight.origin, timestamp_seconds: insight.timestamp?.seconds ?? null,
    timestamp_label: insight.timestamp?.label ?? null, created_at: iso(insight.createdAt),
    updated_at: iso(deletedAt ?? insight.updatedAt ?? insight.createdAt), deleted_at: deletedAt ? iso(deletedAt) : null }
}
export function rowToInsight(row: InsightRow, source: SavedSource, projectIds: string[]): SavedInsight {
  return { id: row.id, title: row.title, content: row.content, source, origin: row.origin,
    ...(row.timestamp_seconds !== null && row.timestamp_label ? { timestamp: { seconds: row.timestamp_seconds, label: row.timestamp_label } } : {}),
    ...(projectIds.length ? { projectIds } : {}), createdAt: rowTime(row.created_at), updatedAt: rowTime(row.updated_at) }
}
export function appliedResultToRow(record: AppliedResultRecord, userId: string, sourceId: string) {
  return { id: record.id, user_id: userId, project_id: record.projectId, source_id: sourceId,
    source_type: record.source.type, source_id_value: record.source.sourceId, result: record.result,
    created_at: iso(record.createdAt), updated_at: iso(record.createdAt) }
}
