import type { AnalysisProvider } from '../providers/types'
import { authenticateMemory } from './auth'
import { askMemory } from './ask'
import type { MemoryConfig } from './config'
import type { EmbeddingProvider } from './embedding'
import { indexSavedMemory } from './indexer'
import { retrieveMemory, validateMemorySearchInput } from './search'

export const memoryPaths = ['/api/memory/index', '/api/memory/search', '/api/memory/ask'] as const

export async function handleMemoryRequest(path: string, raw: unknown, authorization: string | undefined,
  config: MemoryConfig | undefined, embedder: EmbeddingProvider | undefined,
  provider: AnalysisProvider | undefined, signal: AbortSignal): Promise<{ status: number; payload: unknown }> {
  if (!config || !embedder) return { status: 503, payload: { ok: false,
    error: { code: 'backend_unavailable', message: 'Memory setup is incomplete on the local server.' } } }

  const token = /^Bearer ([^\s]+)$/.exec(authorization ?? '')?.[1]
  const { userId, db } = await authenticateMemory(token, config)
  if (path === '/api/memory/index') {
    const result = await indexSavedMemory(db, userId, embedder, signal)
    return { status: 200, payload: { ok: true, result } }
  }

  const input = validateMemorySearchInput(raw)
  if (!input) return { status: 400, payload: { ok: false,
    error: { code: 'malformed_response', message: 'Memory query is invalid.' } } }
  if (path === '/api/memory/search') {
    const hits = await retrieveMemory(db, userId, input, embedder, signal)
    return { status: 200, payload: { ok: true, hits: hits.map(({ content: _content, ...hit }) => hit) } }
  }
  if (!provider) throw new Error('Memory Ask provider was not selected.')
  const answer = await askMemory(db, userId, input, embedder, provider, signal)
  return { status: 200, payload: { ok: true, answer } }
}
