import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { build } from 'esbuild'

const bundle = await build({ stdin: { contents: `
  export { classifyPage } from './src/lib/currentPage.ts'
  export { getXPostId, xSourceIdentity, xContentIdentity } from './src/x/identity.ts'
  export { assembleXThread } from './src/x/thread.ts'
  export { extractXDocument } from './src/content/extractX.ts'
  export { validateXDocument, validateXAnalysis } from './src/x/validation.ts'
  export { prepareXDisplay } from './src/components/xDisplay.ts'
  export { groupXPosts, analyzeX } from './server/xAnalysis.ts'
  export { retrieveContext } from './server/retrieval.ts'
  export { answerQuestion } from './server/ask.ts'
  export { getSourceIdentity, getAskContext } from './src/ask/context.ts'
  export { validateAskRequest, validateAskAnswer } from './src/ask/validation.ts'
  export { sourceFromCurrentPage, manualSourceDraft, analysisDraft } from './src/saved/create.ts'
  export { insightFingerprint, parseSavedInsights } from './src/saved/storage.ts'
  export { createApplyRequest } from './src/apply/create.ts'
  export { validateApplyRequest } from './src/apply/validation.ts'
  export { applyToProject } from './server/apply.ts'
  export { normalizedSourceUrl } from './src/cloud/mappers.ts'
  export { buildMemoryCandidates } from './server/memory/items.ts'
`, resolveDir: process.cwd(), sourcefile: 'x-test-entry.ts' }, bundle: true, write: false, format: 'esm', platform: 'node' })
const x = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`)

const rootId = '1234567890123456789'
const secondId = '1234567890123456790'
const replyId = '1234567890123456791'
const url = `https://x.com/alice/status/${rootId}`
const post = (id, text, handle = 'alice', extras = {}) => ({ id, text, authorHandle: handle,
  authorName: handle === 'alice' ? 'Alice' : 'Bob', url: `https://x.com/${handle}/status/${id}`, ...extras })
const candidates = [post(rootId, '1/3 Build a strong creative strategy by testing distinct concepts.'),
  post(secondId, '2/3 Compare results against contribution margin.', 'alice', { replyToHandle: 'alice', continuationHint: true }),
  post(replyId, 'Unrelated reply about another topic.', 'bob', { replyToHandle: 'alice', continuationHint: true })]
const document = x.assembleXThread(url, candidates)
const page = { status: 'connected', pageType: 'x_thread', title: 'Alice on X', url, hostname: 'x.com', tabId: 12 }
const content = { status: 'ready', content: { url, title: page.title, headings: [], mainText: '', x: document } }
const analysis = { tldr: 'The thread suggests testing distinct creative concepts and comparing results against margin.',
  mainArgument: 'Creative diversity should be measured against business outcomes.',
  keyIdeas: [{ title: 'Test distinct concepts', explanation: 'The author recommends comparing creative approaches.', postId: rootId }],
  claims: [{ claim: 'Margin is a useful measure', context: null, postId: secondId }],
  frameworks: [], examples: [], actionItems: [{ action: 'Compare variants', reason: null, postId: secondId }], caveats: [] }

test('classifies X and Twitter status, profile, and feed pages without treating feeds as posts', () => {
  assert.equal(x.classifyPage(new URL(url)), 'x_post')
  assert.equal(x.classifyPage(new URL(`https://twitter.com/alice/status/${rootId}`)), 'x_post')
  assert.equal(x.classifyPage(new URL('https://x.com/alice')), 'x_profile')
  assert.equal(x.classifyPage(new URL('https://twitter.com/home')), 'x_feed')
  assert.equal(x.classifyPage(new URL('https://x.com/search?q=ads')), 'x_feed')
  assert.equal(x.getXPostId(url), rootId)
  assert.equal(x.getXPostId(`https://twitter.com/alice/status/${rootId}`), rootId)
  assert.equal(x.getXPostId('https://x.com/home'), undefined)
})

test('thread assembly accepts only supported same-author continuations and marks incomplete sequences', () => {
  assert.equal(document.posts.length, 2)
  assert.equal(document.isThread, true)
  assert.equal(document.partial, true)
  assert.ok(!document.combinedText.includes('Unrelated reply'))
  const single = x.assembleXThread(url, [candidates[0], candidates[2]])
  assert.equal(single.posts.length, 1)
  assert.equal(single.partial, true)
  const unrelatedSameAuthor = x.assembleXThread(url, [candidates[0], post(secondId, 'Unrelated post', 'alice')])
  assert.equal(unrelatedSameAuthor.posts.length, 1)
  assert.equal(x.assembleXThread(url, [candidates[2]]), undefined)
})

test('DOM extractor uses visible tweet text and quoted posts without including quoted post as a thread item', () => {
  const previousDocument = globalThis.document, previousLocation = globalThis.location
  const quoteId = '1234567890123456792'
  const link = (href) => ({ href, closest: () => null, getClientRects: () => [{}] })
  const textNode = (text) => ({ textContent: text, closest: () => null, getClientRects: () => [{}] })
  const quote = { querySelectorAll: () => [link(`https://x.com/bob/status/${quoteId}`)],
    querySelector: () => ({ textContent: 'Quoted visible context.', getClientRects: () => [{}] }), getClientRects: () => [{}] }
  const fakeArticle = (id, body, extra = {}) => ({ textContent: `Alice @alice ${extra.context || ''} ${body}`,
    innerText: `Alice @alice ${extra.context || ''} ${body}`,
    closest: () => null, getClientRects: () => [{}],
    querySelectorAll(selector) { return selector.includes('/status/') ? [link(`https://x.com/alice/status/${id}`)] : [textNode(body)] },
    querySelector(selector) { if (selector.includes('quoteTweet')) return extra.quote || null
      if (selector.includes('User-Name')) return { textContent: 'Alice' }
      if (selector.includes('time')) return { dateTime: '2026-09-28T00:00:00Z', closest: () => null }
      return null },
  })
  globalThis.location = new URL(url)
  globalThis.document = { querySelectorAll: () => [fakeArticle(rootId, '1/2 A visible post.', { quote }),
    fakeArticle(secondId, '2/2 A visible continuation.', { context: 'Replying to @alice' })] }
  try {
    const extracted = x.extractXDocument()
    assert.equal(extracted.posts.length, 2)
    assert.equal(extracted.posts[0].quotedPost.text, 'Quoted visible context.')
    assert.equal(extracted.posts[0].quotedPost.id, quoteId)
    assert.ok(!extracted.posts.some((item) => item.id === quoteId))
  } finally { globalThis.document = previousDocument; globalThis.location = previousLocation }
})

test('X document and analysis validation ground post references and hide empty sections', () => {
  assert.ok(x.validateXDocument(document))
  assert.equal(x.validateXDocument({ ...document, canonicalUrl: 'https://x.com/home' }), undefined)
  assert.equal(x.validateXDocument({ ...document, posts: [] }), undefined)
  const parsed = x.validateXAnalysis(analysis, document)
  assert.equal(parsed.claims[0].postId, secondId)
  assert.equal(x.validateXAnalysis({ ...analysis, keyIdeas: undefined }, document), undefined)
  const display = x.prepareXDisplay({ ...parsed, keyIdeas: [...parsed.keyIdeas,
    { title: 'Test distinct concepts', explanation: 'Duplicate' }, { title: '', explanation: 'Blank' }] }, document)
  assert.equal(display.keyIdeas.length, 1)
  assert.equal(display.frameworks.length, 0)
  assert.equal(display.caveats.length, 0)
})

test('normal thread needs one Gemini request; genuinely long threads group posts then merge', async () => {
  let calls = 0
  const provider = { modelName: 'configured-flash-model', async generate(_system, payload, _signal, onRequest, output) {
    calls++; onRequest?.(); assert.equal(output.name, 'x_analysis')
    assert.equal(JSON.parse(payload).metadata.rootPostId, rootId)
    return analysis
  } }
  await x.analyzeX(document, provider, new AbortController().signal)
  assert.equal(calls, 1)
  const posts = Array.from({ length: 30 }, (_, index) => post(`${1234567890123456789n + BigInt(index)}`,
    `${index + 1}/30 ${'Visible long-form thread content. '.repeat(100)}`))
  const long = x.assembleXThread(url, posts)
  assert.ok(long.combinedText.length > 60_000)
  const groups = x.groupXPosts(long.posts, 40_000)
  calls = 0
  await x.analyzeX(long, provider, new AbortController().signal)
  assert.equal(calls, groups.length + 1)
})

test('Ask selects relevant visible posts and validates only grounded post references', async () => {
  const request = x.validateAskRequest({ question: 'What does the second post say about margin?',
    source: { kind: 'x', document } })
  assert.ok(request)
  const selected = x.retrieveContext(request)
  assert.equal(selected.posts[0].id, secondId)
  assert.equal(selected.excerpts.length, 1)
  const answer = await x.answerQuestion(request, { modelName: 'configured-flash-model', async generate(_system, payload, _signal, _onRequest, output) {
    assert.equal(output.name, 'x_answer')
    assert.ok(JSON.parse(payload).excerpts[0].includes('contribution margin'))
    return { answer: 'The author says to compare results against contribution margin.', postIds: [secondId, replyId] }
  } }, new AbortController().signal)
  assert.deepEqual(answer.posts, [{ id: secondId, label: 'Post 2' }])
  assert.deepEqual(x.validateAskAnswer(answer), answer)
})

test('SPA source changes clear old context and change X cache identity', () => {
  const otherUrl = `https://x.com/alice/status/${replyId}`
  assert.equal(x.getSourceIdentity(page), `x:${rootId}`)
  assert.equal(x.getSourceIdentity({ ...page, url: otherUrl }), `x:${replyId}`)
  assert.equal(x.getAskContext({ ...page, url: otherUrl }, content, { status: 'unavailable' }, { status: 'idle' }).status, 'unavailable')
  assert.equal(x.getAskContext(page, { status: 'ready', content: { ...content.content, x: undefined } },
    { status: 'unavailable' }, { status: 'idle' }).status, 'unavailable')
  assert.notEqual(x.xContentIdentity(document), x.xContentIdentity({ ...document, combinedText: `${document.combinedText} Updated` }))
  assert.equal(x.xSourceIdentity(url), `x:${rootId}`)
})

test('Save, Project Apply, cloud identity, and Memory use only intentional X knowledge', async () => {
  const source = x.sourceFromCurrentPage(page, content)
  assert.equal(source.type, 'x')
  assert.equal(x.normalizedSourceUrl(source), `x:${rootId}`)
  assert.equal(x.normalizedSourceUrl({ ...source, url: `https://twitter.com/alice/status/${rootId}?utm_source=share` }), `x:${rootId}`)
  const draft = x.manualSourceDraft(source, content, { status: 'idle' })
  assert.ok(draft.content.includes('Build a strong creative strategy'))
  const insight = x.analysisDraft(source, 'Test distinct concepts', 'Compare creative variants.')
  assert.equal(x.parseSavedInsights([{ ...insight, id: 'saved-1', createdAt: 1 }]).length, 1)
  assert.equal(x.insightFingerprint({ ...insight, origin: 'page' }), `source|x:${rootId}`)
  const project = { id: 'p1', name: 'Amari', description: 'Premium chocolate gifting', goals: ['Improve creative testing'] }
  const apply = x.createApplyRequest({ kind: 'current' }, project, page, content,
    { status: 'unavailable' }, { status: 'idle' }, [])
  assert.equal(apply.source.type, 'x')
  assert.equal(apply.source.sourceId, `x:${rootId}`)
  assert.ok(x.validateApplyRequest(apply)?.xDocument)
  await x.applyToProject(apply, { async generate(_system, payload) {
    const input = JSON.parse(payload)
    assert.ok(input.sourceInformation.excerpts.some((part) => part.includes('creative strategy')))
    assert.ok(input.sourceInformation.excerpts.length <= 4)
    return { summary: 'Try creative variants.', applications: [], experiments: [], metrics: [],
      risksOrCaveats: [], nextActions: [{ action: 'Test two concepts.', priority: null }] }
  } }, new AbortController().signal)
  const cloudSource = { id: 's1', title: source.title, url: source.url }
  assert.equal(x.buildMemoryCandidates({ projects: [], sources: [cloudSource], insights: [], relations: [], applied: [] }).length, 0)
  const memory = x.buildMemoryCandidates({ projects: [], sources: [cloudSource],
    insights: [{ id: 'i1', title: insight.title, content: insight.content, source_id: 's1', origin: 'analysis', updated_at: '2026-09-28' }],
    relations: [], applied: [] })
  assert.equal(memory[0].sourceUrl, source.url)
  assert.equal(memory[0].metadata.xPostId, rootId)
})

test('cloud migration permits X sources while keeping the existing types', async () => {
  const sql = await readFile(new URL('../supabase/migrations/20260928000002_x_sources.sql', import.meta.url), 'utf8')
  assert.match(sql, /'youtube', 'article', 'webpage', 'x'/)
})
