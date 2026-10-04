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
const { validateApplyRequest, validateAppliedContextResult } = await load('src/apply/validation.ts')
const { selectRelevantSavedInsights } = await load('src/apply/retrieval.ts')
const { createApplyRequest } = await load('src/apply/create.ts')
const { applyToProject } = await load('server/apply.ts')
const { appliedContextSchema } = await load('server/applySchema.ts')

const videoId = 'KU9wIGeXD9U'
const url = `https://www.youtube.com/watch?v=${videoId}`
const project = { id: 'project-1', name: 'Amari Chocolatier', type: 'Ecommerce',
  description: 'Premium chocolate gifting brand', goals: ['Improve Meta Ads profitability'],
  context: 'Sells premium chocolates online.', createdAt: 1, updatedAt: 1 }
const segments = Array.from({ length: 250 }, (_, index) => ({ start: index * 10, duration: 10,
  text: index === 200 ? 'Creative testing can improve ad profitability and reduce acquisition cost.'
    : `Discussion segment ${index} about unrelated background.` }))
const request = () => ({ projectId: project.id,
  source: { sourceId: `youtube:${videoId}`, type: 'youtube', title: 'Meta Ads scaling', url, videoId },
  sourceContent: '', segments, project: { name: project.name, description: project.description,
    type: project.type, goals: project.goals, context: project.context }, relevantSavedInsights: [],
})
const result = (timestamp = 2000) => ({ summary: 'Use creative testing for this brand.',
  applications: [{ title: 'Creative diversity', explanation: 'Test gifting and unboxing concepts.', sourceTimestamp: timestamp }],
  experiments: [{ title: 'Creative test', action: 'Test four distinct concepts.', reason: null, successMetric: 'CPA' }],
  metrics: ['CPA', 'Contribution margin'],
  risksOrCaveats: [{ title: 'Margin', explanation: 'Do not judge only by ROAS.' }],
  nextActions: [{ action: 'Define a CPA target.', priority: 'high' }],
})

test('validates Apply input and structured output, rejecting malformed data', () => {
  assert.ok(validateApplyRequest(request()))
  assert.equal(validateApplyRequest({ ...request(), project: { name: '' } }), undefined)
  assert.equal(validateApplyRequest({ ...request(), source: { ...request().source, url: 'chrome://extensions' } }), undefined)
  assert.ok(validateAppliedContextResult(result()))
  assert.equal(validateAppliedContextResult({ ...result(), applications: [{ title: '', explanation: 'x' }] }), undefined)
  assert.deepEqual(validateAppliedContextResult({ ...result(), nextActions: [{ action: 'x', priority: 'urgent' }] }).nextActions,
    [{ action: 'x' }])
  assert.deepEqual(validateAppliedContextResult({ ...result(), nextActions: [{ action: 'x', priority: 'High' }] }).nextActions,
    [{ action: 'x', priority: 'high' }])
})

test('retrieves a few relevant transcript chunks and grounds Apply timestamps', async () => {
  const input = validateApplyRequest(request())
  let calls = 0
  const applied = await applyToProject(input, {
    modelName: 'gemini-3.5-flash-lite',
    async generate(system, payload, _signal, onRequest, output) {
      calls++
      onRequest?.()
      assert.match(system, /SOURCE INFORMATION/)
      assert.deepEqual(output.schema, appliedContextSchema)
      const context = JSON.parse(payload)
      assert.equal(context.projectInformation.name, project.name)
      assert.ok(context.sourceInformation.excerpts.length <= 4)
      assert.ok(context.sourceInformation.excerpts.join('').includes('Creative testing'))
      assert.ok(context.sourceInformation.excerpts.join('').length < segments.map((segment) => segment.text).join('').length)
      assert.deepEqual(context.savedProjectKnowledge, [])
      return result()
    },
  }, new AbortController().signal)
  assert.equal(calls, 1)
  assert.equal(applied.applications[0].sourceTimestamp, 2000)
})

test('strips invented timestamps and uses an individual insight directly', async () => {
  const focused = { ...request(), source: { sourceId: 'insight:youtube', type: 'insight',
    title: 'Creative testing', url, videoId, timestamp: 85, timestamps: [85, 120] }, sourceContent: 'Test distinct creative concepts.', segments: undefined }
  const applied = await applyToProject(validateApplyRequest(focused), {
    async generate(_system, payload) {
      const context = JSON.parse(payload)
      assert.deepEqual(context.sourceInformation.excerpts, ['Test distinct creative concepts.'])
      assert.equal(context.sourceInformation.availableTimestamps, undefined)
      return result(999)
    },
  }, new AbortController().signal)
  assert.equal(applied.applications[0].sourceTimestamp, undefined)
  const grounded = await applyToProject(validateApplyRequest(focused), {
    async generate() { return result(120) },
  }, new AbortController().signal)
  assert.equal(grounded.applications[0].sourceTimestamp, 120)
})

test('sparse project context asks for user details without a Gemini request', async () => {
  const sparse = validateApplyRequest({ ...request(), project: { name: 'Untitled idea' } })
  const applied = await applyToProject(sparse, { async generate() { throw new Error('should not call provider') } }, new AbortController().signal)
  assert.match(applied.summary, /Add a project description/)
  assert.deepEqual(applied.applications, [])
})

test('webpage Apply sends selected text and never returns a video timestamp', async () => {
  const pageText = `${'General background about web marketing. '.repeat(90)}Conversion testing improves gifting checkout. ` +
    'More background about unrelated details. '.repeat(90)
  const pageRequest = validateApplyRequest({ projectId: project.id,
    source: { sourceId: 'page:example.com', type: 'article', title: 'Checkout testing', url: 'https://example.com/article' },
    sourceContent: pageText, project: { name: project.name, goals: project.goals }, relevantSavedInsights: [] })
  const applied = await applyToProject(pageRequest, {
    async generate(_system, payload) {
      const excerpts = JSON.parse(payload).sourceInformation.excerpts
      assert.ok(excerpts.length <= 4)
      assert.ok(excerpts.join('').length < pageText.length)
      assert.ok(excerpts.join('').includes('Conversion testing'))
      return result(20)
    },
  }, new AbortController().signal)
  assert.equal(applied.applications[0].sourceTimestamp, undefined)
})

test('selects only relevant assigned saved insights, never unrelated project knowledge', () => {
  const source = { type: 'youtube', title: 'Meta Ads', url, videoId }
  const make = (id, content, ids) => ({ id, title: content, content, source, origin: 'analysis', createdAt: 1, projectIds: ids })
  const insights = [make('1', 'Creative testing for ad profitability', [project.id]),
    make('2', 'Chocolate gifting occasions', [project.id]), make('3', 'Unrelated private college note', ['other']),
    ...Array.from({ length: 8 }, (_, index) => make(`${index + 4}`, `Other ad profitability detail ${index}`, [project.id]))]
  const selected = selectRelevantSavedInsights(project, 'Creative testing improves ads', insights)
  assert.ok(selected.length <= 4)
  assert.ok(selected.some((item) => item.id === '1'))
  assert.ok(!selected.some((item) => item.id === '3'))
})

test('creates focused and full requests from matching current source only', () => {
  const page = { status: 'connected', pageType: 'youtube_video', title: 'Meta Ads scaling', url, hostname: 'youtube.com', tabId: 1 }
  const content = { status: 'ready', content: { url, title: page.title, headings: [], mainText: '',
    youtube: { videoId, title: page.title, url } } }
  const transcript = { status: 'ready', videoId, transcript: { videoId, segments, fullText: 'text' } }
  const full = createApplyRequest({ kind: 'current' }, project, page, content, transcript, { status: 'idle' }, [])
  assert.equal(full.source.type, 'youtube')
  assert.equal(full.segments.length, segments.length)
  const focused = createApplyRequest({ kind: 'chat', title: 'Answer', content: 'A useful answer.',
    source: { type: 'youtube', title: page.title, url, videoId }, timestamp: 80, timestamps: [80, 130] },
  project, page, content, { status: 'idle' }, { status: 'idle' }, [])
  assert.equal(focused.source.type, 'chat')
  assert.equal(focused.segments, undefined)
  assert.equal(focused.source.timestamp, 80)
  assert.deepEqual(focused.source.timestamps, [80, 130])
  assert.throws(() => createApplyRequest({ kind: 'insight', title: 'Old video', content: 'Stale.',
    source: { type: 'youtube', title: 'Old', url, videoId: 'ABCDEFGHIJK' } },
  project, page, content, transcript, { status: 'idle' }, []), /current source changed/)
})
