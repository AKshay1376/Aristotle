import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { build } from 'esbuild'

const bundled = await build({ stdin: { contents: `
  export { buildMemoryCandidates } from './server/memory/items.ts'
  export { indexSavedMemory } from './server/memory/indexer.ts'
  export { retrieveMemory, validateMemorySearchInput, queryTerms } from './server/memory/search.ts'
  export { askMemory } from './server/memory/ask.ts'
  export { GeminiEmbeddingProvider } from './server/memory/embedding.ts'
  export { getMemoryConfig } from './server/memory/config.ts'
`, resolveDir: process.cwd(), sourcefile: 'memory-test-entry.ts' }, bundle: true, write: false, format: 'esm', platform: 'node' })
const memory = await import(`data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString('base64')}`)
const userId = '11111111-1111-4111-8111-111111111111'
const otherId = '99999999-9999-4999-8999-999999999999'
const projectId = '22222222-2222-4222-8222-222222222222'
const sourceId = '33333333-3333-4333-8333-333333333333'
const insightId = '44444444-4444-4444-8444-444444444444'
const appliedId = '55555555-5555-4555-8555-555555555555'
const stamp = '2026-09-28T00:00:00.000Z'

function fixture() {
  return {
    projects: [{ id: projectId, user_id: userId, name: 'Amari Chocolatier', goals: ['Improve pricing'],
      context: 'Premium chocolate gifting', updated_at: stamp, deleted_at: null }],
    sources: [{ id: sourceId, user_id: userId, title: 'Pricing strategy video',
      url: 'https://youtube.com/watch?v=KU9wIGeXD9U', video_id: 'KU9wIGeXD9U' }],
    saved_insights: [{ id: insightId, user_id: userId, title: 'Contribution margin',
      content: 'Price based on contribution margin after acquisition costs.', source_id: sourceId,
      origin: 'analysis', timestamp_seconds: 872, updated_at: stamp, deleted_at: null }],
    project_insights: [{ project_id: projectId, insight_id: insightId, user_id: userId, deleted_at: null }],
    applied_results: [{ id: appliedId, user_id: userId, project_id: projectId, source_id: sourceId,
      source_type: 'youtube', result: { summary: 'Test premium pricing', applications: [], experiments: [],
        metrics: ['Contribution margin'], risksOrCaveats: [], nextActions: [] }, updated_at: stamp }],
    memory_items: [],
  }
}

function fakeDb(tables) {
  return {
    from(table) {
      let operation = 'select', payload, conflict = 'id', filters = [], range, selected = '*', inFilter, single = false
      const q = {
        select(columns) { selected = columns; return q },
        eq(key, value) { filters.push([key, value]); return q },
        in(key, values) { inFilter = [key, values]; return q },
        order() { return q },
        single() { single = true; return q },
        range(start, end) { range = [start, end]; return q },
        update(value) { operation = 'update'; payload = value; return q },
        insert(value) { operation = 'insert'; payload = value; return q },
        delete() { operation = 'delete'; return q },
        upsert(value, options) { operation = 'upsert'; payload = value; conflict = options?.onConflict ?? 'id'; return q },
        then(resolve) {
          const selectedRows = tables[table].filter((row) => filters.every(([key, value]) => row[key] === value) &&
            (!inFilter || inFilter[1].includes(row[inFilter[0]])))
          if (operation === 'select') {
            const rows = range ? selectedRows.slice(range[0], range[1] + 1) : selectedRows
            const data = rows.map((row) => selected === '*' ? structuredClone(row) :
              Object.fromEntries(selected.split(',').map((key) => [key, structuredClone(row[key])])) )
            return Promise.resolve(resolve({ data: single ? data[0] : data, error: null }))
          }
          if (operation === 'delete') tables[table] = tables[table].filter((row) => !selectedRows.includes(row))
          if (operation === 'update') for (const row of selectedRows) Object.assign(row, structuredClone(payload))
          if (operation === 'upsert' || operation === 'insert') {
            const keys = conflict.split(',')
            const old = tables[table].find((row) => keys.every((key) => row[key] === payload[key]))
            if (operation === 'insert' && tables[table].some((row) => row.user_id === payload.user_id &&
              row.source_type === payload.source_type && row.source_id === payload.source_id)) {
              return Promise.resolve(resolve({ data: null, error: { code: '23505', message: 'duplicate' } }))
            }
            if (old) Object.assign(old, structuredClone(payload))
            else tables[table].push(structuredClone(payload))
          }
          return Promise.resolve(resolve({ data: null, error: null }))
        },
      }
      return q
    },
    async rpc(name, args) {
      assert.equal(name, 'search_memory')
      const vector = JSON.parse(args.query_embedding)
      const rows = tables.memory_items.filter((row) => row.user_id === userId && row.embedding_model === args.required_embedding_model &&
        (!args.scope_project_id || row.project_id === args.scope_project_id || row.project_ids.includes(args.scope_project_id)) &&
        (!args.allowed_source_types || args.allowed_source_types.includes(row.source_type)))
      return { data: rows.map((row) => {
        const embedded = JSON.parse(row.embedding)
        const similarity = embedded.reduce((sum, value, index) => sum + value * vector[index], 0)
        const keyword_score = args.query_terms.filter((term) => `${row.title} ${row.content}`.toLowerCase().includes(term)).length / Math.max(1, args.query_terms.length)
        return { ...row, similarity, keyword_score, score: 0.8 * similarity + 0.2 * keyword_score }
      }).sort((a, b) => b.score - a.score).slice(0, args.match_count), error: null }
    },
  }
}

const embedder = { model: 'gemini-embedding-2', dimensions: 3,
  async embedDocument(title, text) { return /pricing|margin|amari/i.test(`${title} ${text}`) ? [1, 0, 0] : [0, 1, 0] },
  async embedQuery(query) { return /pricing|margin|amari/i.test(query) ? [1, 0, 0] : [0, 1, 0] } }

test('normalizes only intentional saved knowledge and preserves source, timestamp, and project metadata', () => {
  const data = fixture()
  const items = memory.buildMemoryCandidates({ projects: data.projects, sources: data.sources,
    insights: data.saved_insights, relations: data.project_insights, applied: data.applied_results })
  assert.deepEqual(items.map((item) => item.sourceType), ['saved_insight', 'project_context', 'applied_result'])
  assert.deepEqual(items[0].projectIds, [projectId])
  assert.equal(items[0].sourceTimestampSeconds, 872)
  assert.equal(items[0].sourceUrl, data.sources[0].url)
  assert.ok(items.every((item) => !item.content.includes('raw transcript')))
})

test('backfill is incremental and idempotent; edits, reassignment, and deletions update memory', async () => {
  const tables = fixture()
  const db = fakeDb(tables)
  const signal = new AbortController().signal
  const first = await memory.indexSavedMemory(db, userId, embedder, signal, 1)
  assert.equal(first.indexed, 1)
  assert.equal(first.remaining, 2)
  await memory.indexSavedMemory(db, userId, embedder, signal, 1)
  await memory.indexSavedMemory(db, userId, embedder, signal, 1)
  assert.equal(tables.memory_items.length, 3)
  assert.deepEqual(await memory.indexSavedMemory(db, userId, embedder, signal), { indexed: 0, remaining: 0, removed: 0 })
  const before = tables.memory_items.find((item) => item.source_id === insightId).id
  tables.saved_insights[0].content = 'New pricing lesson with stronger contribution margin.'
  await memory.indexSavedMemory(db, userId, embedder, signal)
  assert.equal(tables.memory_items.find((item) => item.source_id === insightId).id, before)
  assert.match(tables.memory_items.find((item) => item.source_id === insightId).content, /New pricing lesson/)
  tables.project_insights[0].deleted_at = stamp
  await memory.indexSavedMemory(db, userId, embedder, signal)
  assert.deepEqual(tables.memory_items.find((item) => item.source_id === insightId).project_ids, [])
  tables.saved_insights[0].deleted_at = stamp
  await memory.indexSavedMemory(db, userId, embedder, signal)
  assert.ok(!tables.memory_items.some((item) => item.source_id === insightId))
})

test('semantic and keyword ranking, project scope, ownership and grounded Ask use only retrieved items', async () => {
  const tables = fixture()
  tables.memory_items.push({ id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', user_id: otherId,
    source_type: 'saved_insight', source_id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', project_id: null,
    project_ids: [], title: 'Secret pricing', content: 'Other user data', embedding: '[1,0,0]',
    embedding_model: embedder.model, source_title: 'Other', source_url: null, source_timestamp_seconds: null, origin: 'analysis' })
  const db = fakeDb(tables)
  await memory.indexSavedMemory(db, userId, embedder, new AbortController().signal)
  const input = { query: 'pricing strategy', projectId, limit: 10 }
  const hits = await memory.retrieveMemory(db, userId, input, embedder, new AbortController().signal)
  assert.ok(hits.length >= 2)
  assert.ok(hits.every((hit) => hit.title !== 'Secret pricing'))
  assert.ok(hits.every((hit) => hit.projectId === projectId))
  assert.equal(hits[0].sourceType, 'applied_result') // exact title terms boost this result
  const provider = { async generate(_system, body) {
    const context = JSON.parse(body)
    assert.ok(context.savedKnowledge.length <= 8)
    assert.ok(!body.includes('Other user data'))
    return { answer: 'Contribution margin informs pricing.', citationIds: [context.savedKnowledge[0].id] }
  } }
  const answer = await memory.askMemory(db, userId, input, embedder, provider, new AbortController().signal)
  assert.match(answer.content, /Contribution margin/)
  assert.equal(answer.citations.length, 1)
  tables.memory_items = tables.memory_items.filter((item) => item.user_id !== userId)
  const empty = await memory.askMemory(db, userId, input, embedder, provider, new AbortController().signal)
  assert.match(empty.content, /could not find enough/)
  assert.deepEqual(empty.citations, [])
})

test('validates queries, config and Gemini embedding errors without exposing a key', async () => {
  assert.equal(memory.validateMemorySearchInput({ query: 'x' }), undefined)
  assert.equal(memory.validateMemorySearchInput({ query: 'pricing', projectId: 'wrong' }), undefined)
  assert.deepEqual(memory.queryTerms('What have I saved about Meta Ads pricing?'), ['meta', 'ads', 'pricing'])
  assert.equal(memory.getMemoryConfig({}), undefined)
  assert.equal(memory.getMemoryConfig({ VITE_SUPABASE_URL: 'https://example.supabase.co', VITE_SUPABASE_ANON_KEY: 'public',
    GEMINI_API_KEY: 'placeholder' }).embeddingModel, 'gemini-embedding-2')
  const original = globalThis.fetch
  try {
    globalThis.fetch = async () => new Response('{}', { status: 429 })
    await assert.rejects(new memory.GeminiEmbeddingProvider('test-secret').embedQuery('pricing', new AbortController().signal), /quota/)
    globalThis.fetch = async () => new Response(JSON.stringify({ embedding: { values: [1] } }), { status: 200 })
    await assert.rejects(new memory.GeminiEmbeddingProvider('test-secret').embedQuery('pricing', new AbortController().signal), /invalid embedding/)
  } finally { globalThis.fetch = original }
})

test('memory migration keeps RLS and search restricted to the authenticated owner', async () => {
  const sql = await readFile(new URL('../supabase/migrations/20260928000001_semantic_memory.sql', import.meta.url), 'utf8')
  assert.match(sql, /create extension if not exists vector/i)
  assert.match(sql, /enable row level security/i)
  assert.match(sql, /security invoker/i)
  assert.match(sql, /m\.user_id = \(select auth\.uid\(\)\)/)
  assert.match(sql, /source_type = 'saved_insight' and exists/)
  assert.match(sql, /revoke all on public\.memory_items from anon/i)
})
