import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import ts from 'typescript'

const compiled = new Map()
async function compile(url) {
  if (compiled.has(url.href)) return compiled.get(url.href)
  const source = await readFile(url, 'utf8')
  let { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } })
  for (const match of outputText.matchAll(/from ['"](\.[^'"]+)['"]/g)) {
    const dependency = await compile(new URL(`${match[1]}.ts`, url))
    outputText = outputText.replace(match[0], `from '${dependency}'`)
  }
  const moduleUrl = `data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`
  compiled.set(url.href, moduleUrl)
  return moduleUrl
}
const load = async (path) => import(await compile(new URL(`../${path}`, import.meta.url)))
const { chooseVersion } = await load('src/cloud/reconcile.ts')
const { setStorageUserId, scopedKey, onStorageScopeChange } = await load('src/cloud/scope.ts')
const { projectToRow, rowToProject, normalizedSourceUrl, sourceToRow, rowToSource,
  insightToRow, rowToInsight, appliedResultToRow } = await load('src/cloud/mappers.ts')

test('account-scoped keys isolate guest and two signed-in users', () => {
  let changes = 0
  const unsubscribe = onStorageScopeChange(() => changes++)
  assert.equal(scopedKey('atreus_projects_v1'), 'atreus_projects_v1')
  setStorageUserId('user-a')
  assert.equal(scopedKey('atreus_projects_v1'), 'atreus_projects_v1:user-a')
  setStorageUserId('user-b')
  assert.equal(scopedKey('atreus_projects_v1'), 'atreus_projects_v1:user-b')
  setStorageUserId(undefined)
  assert.equal(changes, 3)
  unsubscribe()
})

test('newer edits win in either direction and tombstones prevent resurrection', () => {
  assert.equal(chooseVersion(200, 100, 0, true, true), 'local')
  assert.equal(chooseVersion(100, 200, 0, true, true), 'remote')
  assert.equal(chooseVersion(100, 200, 300, true, true), 'deleted')
  assert.equal(chooseVersion(0, 200, 100, false, true), 'remote')
  assert.equal(chooseVersion(200, 0, 0, true, false), 'local')
  assert.equal(chooseVersion(0, 0, 100, false, false), 'deleted')
})

test('project, source, insight, relation IDs and timestamps survive cloud mapping', () => {
  const userId = '11111111-1111-4111-8111-111111111111'
  const project = { id: '22222222-2222-4222-8222-222222222222', name: 'Research', goals: ['A'], createdAt: 1000, updatedAt: 2000 }
  const projectRow = projectToRow(project, userId)
  assert.deepEqual(rowToProject(projectRow), project)
  assert.equal(projectRow.user_id, userId)
  const source = { type: 'youtube', title: 'Video', url: 'https://youtube.com/watch?v=KU9wIGeXD9U', videoId: 'KU9wIGeXD9U' }
  const sourceRow = sourceToRow(source, userId, '33333333-3333-4333-8333-333333333333')
  assert.equal(normalizedSourceUrl(source), 'youtube:KU9wIGeXD9U')
  assert.deepEqual(rowToSource(sourceRow), source)
  const insight = { id: '44444444-4444-4444-8444-444444444444', title: 'Idea', content: 'Useful', source,
    origin: 'analysis', timestamp: { seconds: 7, label: '0:07' }, projectIds: [project.id], createdAt: 3000, updatedAt: 4000 }
  const insightRow = insightToRow(insight, userId, sourceRow.id)
  assert.deepEqual(rowToInsight(insightRow, source, [project.id]), insight)
  assert.equal(insightRow.timestamp_seconds, 7)
  const applied = appliedResultToRow({ id: '55555555-5555-4555-8555-555555555555', projectId: project.id,
    source: { type: 'youtube', sourceId: source.videoId, title: source.title, url: source.url, videoId: source.videoId },
    result: { summary: 'Applied', applications: [], experiments: [], metrics: [], risksOrCaveats: [], nextActions: [] },
    createdAt: 5000 }, userId, sourceRow.id)
  assert.equal(applied.project_id, project.id)
  assert.equal(applied.source_id, sourceRow.id)
  assert.equal(JSON.stringify(applied).includes('transcript'), false)
})

test('SQL migration enables RLS and owner policies for every user table', async () => {
  const sql = await readFile(new URL('../supabase/migrations/20260928000000_initial_cloud.sql', import.meta.url), 'utf8')
  for (const table of ['profiles', 'projects', 'sources', 'saved_insights', 'project_insights', 'applied_results']) {
    assert.match(sql, new RegExp(`alter table public\\.${table} enable row level security`))
    assert.match(sql, new RegExp(`create policy ${table}_owner`))
  }
  assert.match(sql, /foreign key \(project_id, user_id\)/)
  assert.match(sql, /foreign key \(source_id, user_id\)/)
  assert.match(sql, /from anon/)
})
