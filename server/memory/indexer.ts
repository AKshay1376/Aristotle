import { randomUUID } from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { EmbeddingProvider } from './embedding'
import { buildMemoryCandidates, type MemoryCandidate } from './items'

type Existing = { id: string; source_type: string; source_id: string; content_hash: string; embedding_model: string;
  project_id: string | null; project_ids: string[]; source_title: string | null; source_url: string | null;
  source_timestamp_seconds: number | null; origin: string; metadata: Record<string, string>; source_updated_at: string }

function check(error: { message: string } | null): void { if (error) throw new Error('Memory database operation failed.') }
async function allRows<T>(db: SupabaseClient, table: string, userId: string, columns = '*'): Promise<T[]> {
  const result: T[] = []
  for (let start = 0; ; start += 500) {
    const response = await db.from(table).select(columns).eq('user_id', userId).order('id', { ascending: true }).range(start, start + 499)
    check(response.error)
    const rows = response.data as T[]
    result.push(...rows)
    if (rows.length < 500) return result
  }
}

function fields(item: MemoryCandidate) {
  return { project_id: item.projectId, project_ids: item.projectIds, title: item.title, content: item.content,
    source_title: item.sourceTitle, source_url: item.sourceUrl, source_timestamp_seconds: item.sourceTimestampSeconds,
    origin: item.origin, metadata: item.metadata, source_updated_at: item.sourceUpdatedAt, content_hash: item.contentHash }
}

function metadataChanged(old: Existing, item: MemoryCandidate): boolean {
  return old.project_id !== item.projectId || JSON.stringify(old.project_ids ?? []) !== JSON.stringify(item.projectIds) ||
    old.source_title !== item.sourceTitle || old.source_url !== item.sourceUrl ||
    old.source_timestamp_seconds !== item.sourceTimestampSeconds || old.origin !== item.origin ||
    old.source_updated_at !== item.sourceUpdatedAt ||
    JSON.stringify(old.metadata ?? {}) !== JSON.stringify(item.metadata)
}

const running = new Map<string, Promise<{ indexed: number; remaining: number; removed: number }>>()

export function indexSavedMemory(db: SupabaseClient, userId: string, embedder: EmbeddingProvider,
  signal: AbortSignal, batchSize = 3): Promise<{ indexed: number; remaining: number; removed: number }> {
  const active = running.get(userId)
  if (active) return active
  const job = performIndex(db, userId, embedder, signal, batchSize).finally(() => { running.delete(userId) })
  running.set(userId, job)
  return job
}

async function performIndex(db: SupabaseClient, userId: string, embedder: EmbeddingProvider, signal: AbortSignal,
  batchSize: number): Promise<{ indexed: number; remaining: number; removed: number }> {
  const [projects, sources, insights, relations, applied, oldRows] = await Promise.all([
    allRows<Parameters<typeof buildMemoryCandidates>[0]['projects'][number]>(db, 'projects', userId),
    allRows<Parameters<typeof buildMemoryCandidates>[0]['sources'][number]>(db, 'sources', userId),
    allRows<Parameters<typeof buildMemoryCandidates>[0]['insights'][number]>(db, 'saved_insights', userId),
    allRows<Parameters<typeof buildMemoryCandidates>[0]['relations'][number]>(db, 'project_insights', userId),
    allRows<Parameters<typeof buildMemoryCandidates>[0]['applied'][number]>(db, 'applied_results', userId),
    allRows<Existing>(db, 'memory_items', userId,
      'id,source_type,source_id,content_hash,embedding_model,project_id,project_ids,source_title,source_url,source_timestamp_seconds,origin,metadata,source_updated_at'),
  ])
  const candidates = buildMemoryCandidates({ projects, sources, insights, relations, applied })
  const key = (type: string, id: string) => `${type}:${id}`
  const desired = new Map(candidates.map((item) => [key(item.sourceType, item.sourceId), item]))
  const old = new Map(oldRows.map((item) => [key(item.source_type, item.source_id), item]))
  let removed = 0
  for (const row of oldRows) {
    if (desired.has(key(row.source_type, row.source_id))) continue
    const response = await db.from('memory_items').delete().eq('id', row.id).eq('user_id', userId)
    check(response.error)
    removed++
  }
  const needsEmbedding: { item: MemoryCandidate; previous?: Existing }[] = []
  for (const item of candidates) {
    const previous = old.get(key(item.sourceType, item.sourceId))
    if (!previous || previous.content_hash !== item.contentHash || previous.embedding_model !== embedder.model) {
      needsEmbedding.push({ item, previous })
    } else if (metadataChanged(previous, item)) {
      const response = await db.from('memory_items').update({ ...fields(item), updated_at: new Date().toISOString() })
        .eq('id', previous.id).eq('user_id', userId)
      check(response.error)
    }
  }
  let indexed = 0
  for (const { item, previous } of needsEmbedding.slice(0, Math.max(1, Math.min(batchSize, 5)))) {
    if (signal.aborted) throw new Error('Memory indexing was cancelled.')
    const vector = await embedder.embedDocument(item.title, item.content, signal)
    if (vector.length !== embedder.dimensions || vector.some((value) => !Number.isFinite(value))) throw new Error('Embedding provider returned an invalid vector.')
    const values = { ...fields(item), embedding: `[${vector.join(',')}]`,
      embedding_model: embedder.model, updated_at: new Date().toISOString() }
    if (previous) {
      const response = await db.from('memory_items').update(values).eq('id', previous.id).eq('user_id', userId)
      check(response.error)
    } else {
      const response = await db.from('memory_items').insert({ id: randomUUID(), user_id: userId,
        source_type: item.sourceType, source_id: item.sourceId, ...values })
      if (response.error?.code === '23505') {
        // Another device indexed it first. Preserve that stable ID.
        const found = await db.from('memory_items').select('id').eq('user_id', userId)
          .eq('source_type', item.sourceType).eq('source_id', item.sourceId).single()
        check(found.error)
        const currentId = (found.data as { id: string }).id
        const updated = await db.from('memory_items').update(values).eq('id', currentId).eq('user_id', userId)
        check(updated.error)
      } else check(response.error)
    }
    indexed++
  }
  return { indexed, remaining: Math.max(0, needsEmbedding.length - indexed), removed }
}
