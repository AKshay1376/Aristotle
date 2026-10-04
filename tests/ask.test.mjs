import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import ts from 'typescript'

const compiled = new Map()
async function compile(url) {
  const key = url.href
  if (compiled.has(key)) return compiled.get(key)
  const source = await readFile(url, 'utf8')
  let { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  })
  for (const match of outputText.matchAll(/from ['"](\.[^'"]+)['"]/g)) {
    const dependency = await compile(new URL(`${match[1]}.ts`, url))
    outputText = outputText.replace(match[0], `from '${dependency}'`)
  }
  const moduleUrl = `data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`
  compiled.set(key, moduleUrl)
  return moduleUrl
}
async function load(source) {
  return import(await compile(new URL(`../${source}`, import.meta.url)))
}

const { answerQuestion } = await load('server/ask.ts')
const { retrieveContext } = await load('server/retrieval.ts')
const { getAskContext, getSourceIdentity } = await load('src/ask/context.ts')
const { conversationReducer, emptyConversation } = await load('src/ask/conversation.ts')
const { validateAskRequest, validateAskAnswer } = await load('src/ask/validation.ts')

const videoId = 'KU9wIGeXD9U'
const videoPage = (id = videoId) => ({
  status: 'connected', pageType: 'youtube_video', url: `https://www.youtube.com/watch?v=${id}`,
  title: 'Career talk', hostname: 'youtube.com', tabId: 1,
})
const segments = Array.from({ length: 18 }, (_, index) => ({
  start: index * 20, duration: 20,
  text: index === 4 ? 'I moved to Delhi to begin my career.' : `Discussion segment ${index} about the project.`,
}))
const youtubeRequest = (question) => ({
  question,
  source: { kind: 'youtube', videoId, title: 'Career talk', channel: 'Creator', segments },
})
const envelope = (answer, timestamps = []) => ({
  tldr: answer, keyIdeas: [], frameworks: [], claims: [], actionItems: [],
  highlights: timestamps.map((timestamp) => ({ title: 'Relevant moment', explanation: 'Source evidence', timestamp })),
})

test('YouTube Ask retrieves the relevant transcript chunk and returns a grounded clickable timestamp', async () => {
  const request = youtubeRequest('Did he mention Delhi?')
  let calls = 0
  const answer = await answerQuestion(request, {
    async generate(system, input) {
      calls++
      assert.match(system, /does not support an answer/)
      const payload = JSON.parse(input)
      assert.equal(payload.source.videoId, videoId)
      assert.ok(payload.excerpts.some((text) => text.includes('Delhi')))
      assert.ok(payload.excerpts.every((text) => !text.includes('<html')))
      return envelope('Yes. He says he moved to Delhi to begin his career.', [80])
    },
  }, new AbortController().signal)
  assert.equal(calls, 1)
  assert.deepEqual(answer.timestamps, [{ seconds: 80, label: '1:20' }])
})

test('timestamp questions select the requested video moment; unsupported answers remain explicit', async () => {
  const request = youtubeRequest('Explain the part at 1:25.')
  const selected = retrieveContext(request)
  assert.ok(selected.excerpts.some((text) => text.includes('[1:20]')))
  const answer = await answerQuestion(youtubeRequest('What did he say about Mars?'), {
    async generate() { return envelope('The current video does not provide enough information to answer that.') },
  }, new AbortController().signal)
  assert.match(answer.content, /does not provide enough information/)
  assert.deepEqual(answer.timestamps, [])
})

test('specific questions send a smaller transcript selection to Gemini', () => {
  const longSegments = Array.from({ length: 160 }, (_, index) => ({
    start: index * 10, duration: 10,
    text: index === 101 ? 'The Delhi launch was the central turning point.' : `Background discussion ${index}. `.repeat(6),
  }))
  const selected = retrieveContext({
    question: 'What happened with the Delhi launch?',
    source: { kind: 'youtube', videoId, title: 'Long talk', segments: longSegments },
  })
  assert.ok(selected.excerpts.some((text) => text.includes('Delhi launch')))
  assert.ok(selected.segments.length < longSegments.length / 2)
})

test('webpage Ask uses extracted article text and returns no video timestamps', async () => {
  const request = {
    question: 'What is the main point?',
    source: {
      kind: 'webpage', url: 'https://example.com/story', title: 'A story', mainText: 'Navigation text.',
      articleText: 'The article argues for simpler tools.', headings: [{ level: 1, text: 'A story' }],
      metadata: { 'og:type': 'article' },
    },
  }
  assert.ok(validateAskRequest(request))
  const answer = await answerQuestion(request, {
    async generate(_system, input) {
      const payload = JSON.parse(input)
      assert.equal(payload.source.url, 'https://example.com/story')
      assert.ok(payload.excerpts.some((text) => text.includes('simpler tools')))
      assert.ok(payload.excerpts.every((text) => !text.includes('Navigation text')))
      return envelope('It argues for simpler tools.', [7])
    },
  }, new AbortController().signal)
  assert.deepEqual(answer, { content: 'It argues for simpler tools.', timestamps: [] })
})

test('stale transcript is never used for a new video, and navigation clears the conversation', () => {
  const videoB = videoPage('abcdefghijk')
  const stale = getAskContext(videoB, { status: 'loading' }, {
    status: 'ready', videoId, transcript: { videoId, fullText: 'Old video', segments },
  }, { status: 'idle' })
  assert.equal(stale.status, 'waiting')
  const fresh = getAskContext(videoB, { status: 'loading' }, {
    status: 'ready', videoId: 'abcdefghijk', transcript: { videoId: 'abcdefghijk', fullText: 'New video', segments },
  }, { status: 'idle' })
  assert.equal(fresh.status, 'ready')
  assert.equal(fresh.source.videoId, 'abcdefghijk')

  let chat = emptyConversation(getSourceIdentity(videoPage()))
  chat = conversationReducer(chat, { type: 'enqueue', sourceKey: chat.sourceKey, id: 'first', question: 'Question A' })
  assert.equal(chat.messages.length, 1)
  chat = conversationReducer(chat, { type: 'scope', sourceKey: getSourceIdentity(videoB) })
  assert.deepEqual(chat.messages, [])
  assert.deepEqual(chat.pending, [])
})

test('webpage conversations keep hash navigation but clear on a different URL', () => {
  const webpage = (url) => ({ status: 'connected', pageType: 'article', url, title: 'Story', hostname: 'example.com' })
  const first = getSourceIdentity(webpage('https://example.com/story#section-one'))
  assert.equal(first, getSourceIdentity(webpage('https://example.com/story#section-two')))
  const second = getSourceIdentity(webpage('https://example.com/another-story'))
  assert.notEqual(first, second)
  let chat = emptyConversation(first)
  chat = conversationReducer(chat, { type: 'enqueue', sourceKey: first, id: 'question', question: 'What is this about?' })
  chat = conversationReducer(chat, { type: 'scope', sourceKey: second })
  assert.deepEqual(chat.messages, [])
})

test('repeated quick prompts queue separately and a stale completion cannot enter a new source', () => {
  const sourceKey = getSourceIdentity(videoPage())
  let chat = emptyConversation(sourceKey)
  chat = conversationReducer(chat, { type: 'enqueue', sourceKey, id: 'one', question: 'What are the key ideas?' })
  chat = conversationReducer(chat, { type: 'enqueue', sourceKey, id: 'two', question: 'What are the key ideas?' })
  assert.equal(chat.messages.length, 2)
  assert.equal(chat.pending.length, 2)
  chat = conversationReducer(chat, { type: 'start', sourceKey, id: 'one' })
  chat = conversationReducer(chat, { type: 'scope', sourceKey: 'webpage:https://example.com/' })
  chat = conversationReducer(chat, { type: 'complete', sourceKey, id: 'one', answer: { content: 'Old answer', timestamps: [] } })
  assert.deepEqual(chat.messages, [])
})

test('Ask validates malformed inputs and propagates provider errors', async () => {
  assert.equal(validateAskRequest({ question: 'Hello', source: { kind: 'youtube', videoId: 'wrong' } }), undefined)
  assert.equal(validateAskAnswer({ content: '', timestamps: [] }), undefined)
  const failure = Object.assign(new Error('Gemini quota or rate limit reached.'), { code: 'rate_limited' })
  await assert.rejects(answerQuestion(youtubeRequest('Hello'), {
    async generate() { throw failure },
  }, new AbortController().signal), (error) => error === failure)
})

test('Ask debug logs source identity and retrieval size without question or page text', async () => {
  const previousDebug = process.env.ATREUS_DEBUG
  const previousConsole = console.debug
  const lines = []
  process.env.ATREUS_DEBUG = 'true'
  console.debug = (...args) => { lines.push(args.join(' ')) }
  try {
    await answerQuestion(youtubeRequest('Did he mention Delhi?'), {
      modelName: 'gemini-3.5-flash-lite',
      async generate() { return envelope('Yes, Delhi is mentioned.') },
    }, new AbortController().signal, 42)
    assert.ok(lines.some((line) => line.includes('sourceType=youtube') && line.includes(`sourceId=${videoId}`)))
    assert.ok(lines.some((line) => line.includes('chunks=') && line.includes('contextChars=')))
    assert.ok(lines.some((line) => line.includes('provider_request_started id=42')))
    assert.ok(lines.every((line) => !line.includes('Did he mention Delhi?')))
  } finally {
    console.debug = previousConsole
    if (previousDebug === undefined) delete process.env.ATREUS_DEBUG
    else process.env.ATREUS_DEBUG = previousDebug
  }
})
