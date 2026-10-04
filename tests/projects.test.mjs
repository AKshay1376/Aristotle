import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import ts from 'typescript'

const compiled = new Map()
async function compile(url) {
  if (compiled.has(url.href)) return compiled.get(url.href)
  const source = await readFile(url, 'utf8')
  let { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  })
  for (const match of outputText.matchAll(/from ['"](\.[^'"]+)['"]/g)) {
    const dependency = await compile(new URL(`${match[1]}.ts`, url))
    outputText = outputText.replace(match[0], `from '${dependency}'`)
  }
  const moduleUrl = `data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`
  compiled.set(url.href, moduleUrl)
  return moduleUrl
}
const load = async (source) => import(await compile(new URL(`../${source}`, import.meta.url)))
const { createProject, updateProject, deleteProject, getProjects, getProjectById, PROJECTS_KEY } = await load('src/projects/storage.ts')
const { projectInsights, projectInsightCount, setInsightProject } = await load('src/projects/relations.ts')
const { saveInsight, getSavedInsights, SAVED_INSIGHTS_KEY } = await load('src/saved/storage.ts')
const { openSavedInsight } = await load('src/saved/open.ts')

function mockStorage(initialProjects = [], initialInsights = []) {
  const data = { [PROJECTS_KEY]: initialProjects, [SAVED_INSIGHTS_KEY]: initialInsights }
  globalThis.chrome = { storage: { local: {
    async get(key) { return { [key]: structuredClone(data[key]) } },
    async set(items) { await new Promise((resolve) => setTimeout(resolve, 1)); Object.assign(data, structuredClone(items)) },
  } } }
  return data
}

const source = { type: 'youtube', title: 'Example video', url: 'https://www.youtube.com/watch?v=KU9wIGeXD9U', videoId: 'KU9wIGeXD9U', channel: 'Creator' }
const insightDraft = (title, seconds) => ({ title, content: `${title} detail`, source, origin: 'analysis', timestamp: { seconds, label: `0:${String(seconds).padStart(2, '0')}` } })

test('Aristotle loads and updates legacy saved data without migrating keys or identities', async () => {
  const project = { id: 'existing-project', name: 'Research', createdAt: 1000, updatedAt: 1000 }
  const insight = { ...insightDraft('Existing idea', 17), id: 'existing-insight',
    projectIds: [project.id], createdAt: 1000, updatedAt: 1000 }
  // Hard-coded historical keys: this fixture must remain independent of the current constants.
  const data = { atreus_projects_v1: [project], atreus_saved_insights_v1: [insight] }
  globalThis.chrome = { storage: { local: {
    async get(key) { return { [key]: structuredClone(data[key]) } },
    async set(items) { Object.assign(data, structuredClone(items)) },
  } } }
  assert.deepEqual(await getProjects(), [project])
  assert.deepEqual(await getSavedInsights(), [insight])
  const updated = await updateProject(project.id, { name: 'Updated research' })
  assert.equal(updated.id, project.id)
  assert.equal(updated.createdAt, project.createdAt)
  assert.equal(data.atreus_projects_v1[0].name, 'Updated research')
  assert.equal((await saveInsight(insight)).created, false)
  assert.deepEqual(data.atreus_saved_insights_v1, [insight])
  assert.deepEqual(Object.keys(data).sort(), ['atreus_projects_v1', 'atreus_saved_insights_v1'])
})

test('creates and retrieves a project with explicit user fields', async () => {
  mockStorage()
  const fields = { name: 'Amari Chocolatier', type: 'Ecommerce', description: 'Premium chocolate gifting',
    goals: ['Improve Meta Ads profitability', 'Increase conversion rate'], context: 'Online chocolate brand.' }
  const project = await createProject(fields)
  assert.ok(project.id)
  assert.deepEqual(await getProjectById(project.id), project)
  assert.deepEqual(await getProjects(), [project])
})

test('updates project details without changing identity or creation time', async () => {
  mockStorage()
  const project = await createProject({ name: 'Before' })
  const updated = await updateProject(project.id, { name: 'After', goals: ['Learn React'], context: 'My own notes.' })
  assert.equal(updated.id, project.id)
  assert.equal(updated.createdAt, project.createdAt)
  assert.equal(updated.name, 'After')
  assert.deepEqual(updated.goals, ['Learn React'])
  assert.deepEqual(await getProjectById(project.id), updated)
})

test('concurrent project creation serializes writes and persists both', async () => {
  const data = mockStorage()
  await Promise.all([createProject({ name: 'Research' }), createProject({ name: 'College' })])
  assert.equal((await getProjects()).length, 2)
  assert.equal(data[PROJECTS_KEY].length, 2)
})

test('malformed project data is skipped and repaired on the next write', async () => {
  const data = mockStorage([{ name: '' }, { id: 'bad', name: 'Broken', createdAt: 'yesterday' }])
  assert.deepEqual(await getProjects(), [])
  await createProject({ name: 'Valid' })
  assert.equal(data[PROJECTS_KEY].length, 1)
  mockStorage({ invalid: true })
  assert.deepEqual(await getProjects(), [])
})

test('assigns one insight to multiple projects, counts it once in each, and removes one relationship', async () => {
  mockStorage()
  const [first, second] = await Promise.all([createProject({ name: 'One' }), createProject({ name: 'Two' })])
  const insight = (await saveInsight(insightDraft('Useful idea', 17))).item
  await Promise.all([setInsightProject(insight.id, first.id, true), setInsightProject(insight.id, second.id, true)])
  let saved = await getSavedInsights()
  assert.deepEqual(new Set(saved[0].projectIds), new Set([first.id, second.id]))
  assert.equal(projectInsightCount(first.id, saved), 1)
  assert.equal(projectInsightCount(second.id, saved), 1)
  assert.deepEqual(projectInsights(first.id, saved).map((item) => item.id), [insight.id])
  await setInsightProject(insight.id, first.id, false)
  saved = await getSavedInsights()
  assert.deepEqual(saved[0].projectIds, [second.id])
  assert.equal(projectInsightCount(first.id, saved), 0)
  assert.equal(projectInsightCount(second.id, saved), 1)
  assert.equal(saved[0].timestamp.seconds, 17)
})

test('deleting a project removes only its links and preserves saved insights and other memberships', async () => {
  mockStorage()
  const first = await createProject({ name: 'One' })
  const second = await createProject({ name: 'Two' })
  const insight = (await saveInsight(insightDraft('Keep this', 7))).item
  await setInsightProject(insight.id, first.id, true)
  await setInsightProject(insight.id, second.id, true)
  assert.equal(await deleteProject(first.id), true)
  assert.equal(await getProjectById(first.id), undefined)
  const remaining = await getSavedInsights()
  assert.equal(remaining.length, 1)
  assert.equal(remaining[0].id, insight.id)
  assert.deepEqual(remaining[0].projectIds, [second.id])
  assert.equal(await deleteProject(first.id), false)
})

test('project insight source and timestamp actions open the source and jump to its time', async () => {
  mockStorage()
  const project = await createProject({ name: 'Research' })
  const insight = (await saveInsight(insightDraft('Interesting moment', 42))).item
  await setInsightProject(insight.id, project.id, true)
  const linked = projectInsights(project.id, await getSavedInsights())[0]
  const opened = []
  globalThis.chrome.tabs = { async create(options) { opened.push(options.url) } }
  assert.equal(await openSavedInsight(linked, false), true)
  assert.equal(opened[0], source.url)
  assert.equal(await openSavedInsight(linked, true), true)
  assert.equal(new URL(opened[1]).searchParams.get('t'), '42s')
  globalThis.chrome.scripting = { async executeScript() { return [{ result: true }] } }
  assert.equal(await openSavedInsight(linked, true, 5, source.videoId), true)
  assert.equal(opened.length, 2)
})
