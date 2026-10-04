import assert from 'node:assert/strict'
import { test } from 'node:test'
import { build } from 'esbuild'

const bundle = await build({ stdin: { contents: `
  export { syncCloud, importGuestData, guestDataCounts, queueAppliedResult } from './src/cloud/sync.ts'
  export { setStorageUserId, scopedKey } from './src/cloud/scope.ts'
  export { recordDeletion } from './src/cloud/tombstones.ts'
  export { restoreAuthSession, authenticate, endAuthSession } from './src/cloud/auth.ts'
`, resolveDir: process.cwd(), sourcefile: 'cloud-test-entry.ts' }, bundle: true, write: false,
  format: 'esm', platform: 'node', define: { 'import.meta.env.VITE_SUPABASE_URL': '""',
    'import.meta.env.VITE_SUPABASE_ANON_KEY': '""' } })
const cloud = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`)

function storage(initial = {}) {
  const data = structuredClone(initial)
  globalThis.chrome = { storage: { local: {
    async get(keys) {
      if (typeof keys === 'string') return { [keys]: structuredClone(data[keys]) }
      return Object.fromEntries(keys.map((key) => [key, structuredClone(data[key])]))
    },
    async set(items) { Object.assign(data, structuredClone(items)) },
    async remove(key) { delete data[key] },
  } } }
  return data
}

function fakeClient() {
  const tables = Object.fromEntries(['profiles', 'projects', 'sources', 'saved_insights', 'project_insights', 'applied_results'].map((name) => [name, []]))
  let fail = false
  const client = { from(table) {
    let operation = 'select', payload, conflict = 'id', selected = '*', filters = [], range
    const query = {
      select(columns) { selected = columns; return query },
      eq(key, value) { filters.push([key, value]); return query },
      range(start, end) { range = [start, end]; return query },
      single() { return query },
      insert(value) { operation = 'insert'; payload = value; return query },
      upsert(value, options) { operation = 'upsert'; payload = value; conflict = options?.onConflict ?? 'id'; return query },
      then(resolve) {
        if (fail) return Promise.resolve(resolve({ data: null, error: { message: 'Supabase unavailable' } }))
        if (operation === 'select') {
          let rows = tables[table].filter((row) => filters.every(([key, value]) => row[key] === value))
          if (range) rows = rows.slice(range[0], range[1] + 1)
          const data = selected === 'id' ? rows.map((row) => ({ id: row.id })) : rows
          return Promise.resolve(resolve({ data: selected === 'id' && !range ? data[0] : data, error: null }))
        }
        const values = Array.isArray(payload) ? payload : [payload]
        for (const value of values) {
          const keys = conflict.split(',')
          const index = tables[table].findIndex((row) => keys.every((key) => row[key] === value[key]))
          if (operation === 'insert' && index >= 0) return Promise.resolve(resolve({ data: null, error: { code: '23505', message: 'duplicate' } }))
          if (index >= 0) tables[table][index] = { ...tables[table][index], ...structuredClone(value) }
          else tables[table].push(structuredClone(value))
        }
        const data = selected === 'id' ? { id: values[0].id } : null
        return Promise.resolve(resolve({ data, error: null }))
      },
    }
    return query
  } }
  return { client, tables, setFail(value) { fail = value } }
}

const userId = '11111111-1111-4111-8111-111111111111'
const projectId = '22222222-2222-4222-8222-222222222222'
const insightId = '33333333-3333-4333-8333-333333333333'
const source = { type: 'youtube', title: 'Video', url: 'https://youtube.com/watch?v=KU9wIGeXD9U', videoId: 'KU9wIGeXD9U' }
const project = { id: projectId, name: 'Research', createdAt: 1000, updatedAt: 2000 }
const insight = { id: insightId, title: 'Idea', content: 'Useful', source, origin: 'analysis', projectIds: [projectId],
  createdAt: 3000, updatedAt: 4000 }

test('email sign-in, session restoration, and sign-out switch the local account scope', async () => {
  const session = { user: { id: userId, email: 'user@example.com' } }
  const client = { auth: {
    async getSession() { return { data: { session }, error: null } },
    async signInWithPassword() { return { data: { session }, error: null } },
    async signUp() { return { data: { session: null }, error: null } },
    async signOut() { return { error: null } },
  } }
  cloud.setStorageUserId(undefined)
  assert.equal((await cloud.restoreAuthSession(client)).user.id, userId)
  assert.equal(cloud.scopedKey('key'), `key:${userId}`)
  assert.equal((await cloud.authenticate(client, 'user@example.com', 'password', false)).message, '')
  assert.match((await cloud.authenticate(client, 'new@example.com', 'password', true)).message, /confirm/)
  await cloud.endAuthSession(client)
  assert.equal(cloud.scopedKey('key'), 'key')
})

test('first login imports local records once, preserves relations, deduplicates sources and syncs back', async () => {
  cloud.setStorageUserId(undefined)
  const data = storage({ atreus_projects_v1: [project], atreus_saved_insights_v1: [insight,
    { ...insight, id: '44444444-4444-4444-8444-444444444444', title: 'Other', content: 'Another', createdAt: 5000, updatedAt: 5000 }] })
  assert.deepEqual(await cloud.guestDataCounts(), { projects: 1, insights: 2 })
  cloud.setStorageUserId(userId)
  const db = fakeClient()
  await cloud.importGuestData(userId)
  await cloud.syncCloud(userId, db.client)
  assert.equal(db.tables.projects.length, 1)
  assert.equal(db.tables.saved_insights.length, 2)
  assert.equal(db.tables.sources.length, 1)
  assert.equal(db.tables.project_insights.length, 2)
  assert.equal(db.tables.profiles.length, 1)
  assert.equal(data.atreus_projects_v1.length, 1)
  await cloud.syncCloud(userId, db.client)
  assert.equal(db.tables.sources.length, 1)
  assert.equal(db.tables.project_insights.length, 2)
  data[`atreus_projects_v1:${userId}`] = []
  data[`atreus_saved_insights_v1:${userId}`] = []
  await cloud.syncCloud(userId, db.client)
  assert.equal(data[`atreus_projects_v1:${userId}`].length, 1)
  assert.deepEqual(data[`atreus_saved_insights_v1:${userId}`][0].projectIds, [projectId])
  cloud.setStorageUserId(undefined)
})

test('newest update wins, delete sync is durable, Apply results persist, and failures keep local data', async () => {
  cloud.setStorageUserId(userId)
  const data = storage({ [`atreus_projects_v1:${userId}`]: [project], [`atreus_saved_insights_v1:${userId}`]: [insight] })
  const db = fakeClient()
  await cloud.syncCloud(userId, db.client)
  data[`atreus_projects_v1:${userId}`][0].name = 'Newer local'
  data[`atreus_projects_v1:${userId}`][0].updatedAt = 9000
  await cloud.syncCloud(userId, db.client)
  assert.equal(db.tables.projects[0].name, 'Newer local')
  db.tables.projects[0].name = 'Newer remote'
  db.tables.projects[0].updated_at = new Date(10000).toISOString()
  await cloud.syncCloud(userId, db.client)
  assert.equal(data[`atreus_projects_v1:${userId}`][0].name, 'Newer remote')
  await cloud.queueAppliedResult({ id: '55555555-5555-4555-8555-555555555555', projectId, createdAt: 11000,
    source: { type: 'youtube', title: 'Video', url: source.url, videoId: source.videoId, sourceId: source.videoId },
    result: { summary: 'Applied', applications: [], experiments: [], metrics: [], risksOrCaveats: [], nextActions: [] } })
  assert.equal(data[`atreus_applied_results_v1:${userId}`].length, 1) // retained locally until a sync succeeds
  await cloud.syncCloud(userId, db.client)
  assert.equal(db.tables.applied_results.length, 1)
  assert.equal(data[`atreus_applied_results_v1:${userId}`].length, 0)
  await cloud.recordDeletion('insights', insightId)
  data[`atreus_saved_insights_v1:${userId}`] = []
  await cloud.syncCloud(userId, db.client)
  assert.ok(db.tables.saved_insights[0].deleted_at)
  await cloud.syncCloud(userId, db.client)
  assert.equal(data[`atreus_saved_insights_v1:${userId}`].length, 0)
  db.setFail(true)
  await assert.rejects(cloud.syncCloud(userId, db.client), /Supabase unavailable/)
  assert.equal(data[`atreus_projects_v1:${userId}`].length, 1)
  cloud.setStorageUserId(undefined)
})
