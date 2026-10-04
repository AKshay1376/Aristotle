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
const { sourceFromCurrentPage, manualSourceDraft, analysisDraft, chatAnswerDraft } = await load('src/saved/create.ts')
const { getSavedInsights, saveInsight, removeInsight, isInsightSaved, SAVED_INSIGHTS_KEY } = await load('src/saved/storage.ts')

const videoId = 'KU9wIGeXD9U'
const videoUrl = `https://www.youtube.com/watch?v=${videoId}`
const videoPage = { status: 'connected', pageType: 'youtube_video', title: 'Example video', url: videoUrl }
const videoContent = { status: 'ready', content: {
  url: videoUrl, title: 'Example video', headings: [], mainText: '',
  youtube: { videoId, title: 'Example video', channel: 'Creator', description: 'Video description', url: videoUrl },
} }

function mockStorage(initial) {
  const data = { [SAVED_INSIGHTS_KEY]: initial }
  let failSet = false
  globalThis.chrome = { storage: { local: {
    async get(key) { return { [key]: structuredClone(data[key]) } },
    async set(items) {
      if (failSet) throw new Error('simulated storage failure')
      await new Promise((resolve) => setTimeout(resolve, 1))
      Object.assign(data, structuredClone(items))
    },
  } } }
  return { data, failWrites() { failSet = true } }
}

test('saves an analysis insight with its original timestamp and prevents a duplicate save', async () => {
  mockStorage([])
  const source = sourceFromCurrentPage(videoPage, videoContent)
  const draft = analysisDraft(source, 'Confidence and Ambition', 'He discusses ambition.', 85.4)
  const first = await saveInsight(draft)
  const second = await saveInsight({ ...draft, title: 'Same idea, renamed' })
  assert.equal(first.created, true)
  assert.equal(second.created, false)
  assert.equal(first.item.id, second.item.id)
  assert.deepEqual(first.item.timestamp, { seconds: 85.4, label: '1:25' })
  assert.equal((await getSavedInsights()).length, 1)
  assert.equal(isInsightSaved(draft, await getSavedInsights()), true)
})

test('saves only Ask assistant answers with their source and first timestamp', async () => {
  mockStorage([])
  const source = sourceFromCurrentPage(videoPage, videoContent)
  assert.equal(chatAnswerDraft(source, { id: 'q', role: 'user', content: 'What happened?' }), undefined)
  const draft = chatAnswerDraft(source, { id: 'a', role: 'assistant', content: 'He moved to Delhi. This began his career.', timestamps: [{ seconds: 80, label: '1:20' }] })
  const result = await saveInsight(draft)
  assert.equal(result.item.origin, 'chat')
  assert.equal(result.item.content, 'He moved to Delhi. This began his career.')
  assert.equal(result.item.source.videoId, videoId)
  assert.deepEqual(result.item.timestamp, { seconds: 80, label: '1:20' })
})

test('manual Save stores a YouTube source, title, URL, channel and available summary without another request', async () => {
  mockStorage([])
  const source = sourceFromCurrentPage(videoPage, videoContent)
  const draft = manualSourceDraft(source, videoContent, { status: 'ready', videoId,
    analysis: { tldr: 'A concise existing summary.', keyIdeas: [], frameworks: [], claims: [], actionItems: [], highlights: [] } })
  const saved = (await saveInsight(draft)).item
  assert.equal(saved.origin, 'page')
  assert.deepEqual(saved.source, { type: 'youtube', title: 'Example video', url: videoUrl, videoId, channel: 'Creator' })
  assert.equal(saved.content, 'A concise existing summary.')
})

test('manual Save stores a webpage source and its existing description', async () => {
  mockStorage([])
  const url = 'https://example.com/article'
  const page = { status: 'connected', pageType: 'article', title: 'Example article', url }
  const content = { status: 'ready', content: { url, title: 'Example article', description: 'An existing description.', headings: [], mainText: 'Full article text.' } }
  const source = sourceFromCurrentPage(page, content)
  const saved = (await saveInsight(manualSourceDraft(source, content, { status: 'idle' }))).item
  assert.equal(saved.source.type, 'article')
  assert.equal(saved.source.url, url)
  assert.equal(saved.content, 'An existing description.')
})

test('concurrent saves serialize, persist, and survive a fresh read', async () => {
  const storage = mockStorage([])
  const source = sourceFromCurrentPage(videoPage, videoContent)
  const drafts = [analysisDraft(source, 'One', 'First'), analysisDraft(source, 'Two', 'Second')]
  await Promise.all(drafts.map(saveInsight))
  const persisted = await getSavedInsights()
  assert.equal(persisted.length, 2)
  assert.deepEqual(storage.data[SAVED_INSIGHTS_KEY], persisted)
})

test('manual source saves deduplicate by video ID even when watch URL changes', async () => {
  mockStorage([])
  const source = sourceFromCurrentPage(videoPage, videoContent)
  const changedUrl = { ...source, url: `${videoUrl}&feature=share` }
  const first = await saveInsight(manualSourceDraft(source, videoContent, { status: 'idle' }))
  const second = await saveInsight(manualSourceDraft(changedUrl, { status: 'unavailable' }, { status: 'idle' }))
  assert.equal(first.item.id, second.item.id)
  assert.equal(second.created, false)
})

test('remove deletes one saved insight and reports a storage failure safely', async () => {
  const storage = mockStorage([])
  const source = sourceFromCurrentPage(videoPage, videoContent)
  const item = (await saveInsight(analysisDraft(source, 'Idea', 'Useful detail'))).item
  storage.failWrites()
  await assert.rejects(removeInsight(item.id), /Could not remove/)
  assert.equal((await getSavedInsights()).length, 1)
  mockStorage([item])
  assert.equal(await removeInsight(item.id), true)
  assert.equal(await removeInsight(item.id), false)
  assert.deepEqual(await getSavedInsights(), [])
})

test('malformed storage entries are skipped and valid entries survive repair on next save', async () => {
  mockStorage([])
  const source = sourceFromCurrentPage(videoPage, videoContent)
  const valid = (await saveInsight(analysisDraft(source, 'Good insight', 'Useful detail'))).item
  const storage = mockStorage([{ nonsense: true }, valid, { ...valid, id: 'duplicate' }, { ...valid, id: 'bad', source: { url: 'javascript:alert(1)' } }])
  assert.deepEqual(await getSavedInsights(), [valid])
  await saveInsight(analysisDraft(source, 'Another insight', 'More detail'))
  assert.equal(storage.data[SAVED_INSIGHTS_KEY].length, 2)
  mockStorage({ malformed: true })
  assert.deepEqual(await getSavedInsights(), [])
})

test('missing Chrome storage reports a safe error', async () => {
  delete globalThis.chrome
  await assert.rejects(getSavedInsights(), /Chrome local storage is unavailable/)
})
