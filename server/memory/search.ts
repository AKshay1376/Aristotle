import type { SupabaseClient } from '@supabase/supabase-js'
import type { MemorySearchInput, MemoryHit, MemorySourceType } from '../../src/memory/types'
import type { EmbeddingProvider } from './embedding'

type SearchRow = { id: string; title: string; content: string; source_type: MemorySourceType; source_id: string;
  project_id: string | null; project_ids: string[]; source_title: string | null; source_url: string | null;
  source_timestamp_seconds: number | null; origin: string; similarity: number; keyword_score: number; score: number }
export type RetrievedMemory = MemoryHit & { content: string }
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const allowed = new Set<MemorySourceType>(['saved_insight', 'applied_result', 'project_context'])
const stop = new Set(['what', 'have', 'about', 'your', 'from', 'with', 'that', 'this', 'could', 'would', 'which', 'where',
  'find', 'everything', 'saved', 'across', 'ideas', 'help', 'learned', 'search', 'into', 'only', 'show'])

export function validateMemorySearchInput(value: unknown): MemorySearchInput | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined
  const raw = value as Record<string, unknown>
  const query = typeof raw.query === 'string' ? raw.query.trim() : ''
  if (query.length < 3 || query.length > 500) return undefined
  if (raw.projectId !== undefined && (typeof raw.projectId !== 'string' || !uuid.test(raw.projectId))) return undefined
  if (raw.limit !== undefined && (!Number.isInteger(raw.limit) || (raw.limit as number) < 1 || (raw.limit as number) > 30)) return undefined
  if (raw.sourceTypes !== undefined && (!Array.isArray(raw.sourceTypes) || raw.sourceTypes.length > 3 ||
    raw.sourceTypes.some((item) => !allowed.has(item)))) return undefined
  return { query, ...(raw.projectId ? { projectId: raw.projectId as string } : {}),
    ...(raw.limit ? { limit: raw.limit as number } : {}),
    ...(raw.sourceTypes ? { sourceTypes: raw.sourceTypes as MemorySourceType[] } : {}) }
}

export function queryTerms(query: string): string[] {
  return [...new Set(query.toLowerCase().match(/[\p{L}\p{N}]{2,}/gu)?.filter((term) => !stop.has(term)) ?? [])].slice(0, 12)
}

export async function retrieveMemory(db: SupabaseClient, userId: string, input: MemorySearchInput,
  embedder: EmbeddingProvider, signal: AbortSignal): Promise<RetrievedMemory[]> {
  const vector = await embedder.embedQuery(input.query, signal)
  if (vector.length !== embedder.dimensions || vector.some((value) => !Number.isFinite(value))) throw new Error('Invalid query embedding.')
  const response = await db.rpc('search_memory', { query_embedding: `[${vector.join(',')}]`,
    required_embedding_model: embedder.model, query_terms: queryTerms(input.query),
    scope_project_id: input.projectId ?? null, allowed_source_types: input.sourceTypes ?? null,
    match_count: Math.min(50, (input.limit ?? 12) * 3) })
  if (response.error) throw new Error('Memory search is temporarily unavailable.')
  const rows = (response.data ?? []) as SearchRow[]
  const projectIds = [...new Set(rows.flatMap((row) => row.project_id ? [row.project_id] : row.project_ids ?? []))]
  const projectNames = new Map<string, string>()
  if (projectIds.length) {
    const projects = await db.from('projects').select('id,name').eq('user_id', userId).in('id', projectIds)
    if (!projects.error) for (const item of projects.data as { id: string; name: string }[]) projectNames.set(item.id, item.name)
  }
  return rows.filter((row) => Number(row.similarity) >= 0.4 || Number(row.keyword_score) > 0).map((row) => {
    const title = row.title.toLowerCase()
    const exact = title.includes(input.query.toLowerCase()) ? 0.15 : 0
    const projectId = row.project_id ?? (input.projectId && row.project_ids?.includes(input.projectId) ? input.projectId : row.project_ids?.[0])
    const score = Math.min(1.2, Number(row.score) + exact)
    return { id: row.id, title: row.title, snippet: row.content.slice(0, 600), content: row.content,
      sourceType: row.source_type, sourceId: row.source_id, ...(row.source_title ? { sourceTitle: row.source_title } : {}),
      ...(row.source_url ? { sourceUrl: row.source_url } : {}), ...(projectId ? { projectId } : {}),
      ...(projectId && projectNames.get(projectId) ? { projectName: projectNames.get(projectId) } : {}),
      ...(row.source_timestamp_seconds !== null ? { timestampSeconds: row.source_timestamp_seconds } : {}),
      origin: row.origin, similarity: Number(row.similarity), score }
  }).sort((a, b) => b.score - a.score).slice(0, input.limit ?? 12)
}
