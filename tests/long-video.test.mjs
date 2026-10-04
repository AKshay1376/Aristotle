import assert from 'node:assert/strict'
import { test } from 'node:test'
import { build } from 'esbuild'

const bundle = await build({ stdin: { sourcefile: 'long-video-test-entry.ts', resolveDir: process.cwd(), contents: `
  export { analyzeVideo } from './server/analysis.ts'
  export { chunkTranscript } from './src/ai/chunking.ts'
  export { normalizeVideoTranscript } from './src/youtube/normalizeVideo.ts'
  export { validateVideoSection } from './server/videoSections.ts'
  export { calculateVideoCoverage } from './server/videoCoverage.ts'
  export { videoCacheIdentity, getCompleteSections } from './server/videoSectionCache.ts'
  export { retrieveContext, isBroadVideoQuestion } from './server/retrieval.ts'
  export { answerQuestion } from './server/ask.ts'
` }, bundle: true, write: false, format: 'esm', platform: 'node' })
const video = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`)

const videoId = 'KU9wIGeXD9U'
const makeSegments = (minutes, textSize = 120) => Array.from({ length: minutes * 6 }, (_, index) => ({
  start: index * 10, duration: 10,
  text: `Segment ${index} topic ${index % 4} ` + 'spoken detail '.repeat(Math.ceil(textSize / 14)),
}))
const finalAnalysis = (lastTime = 0) => ({
  tldr: 'A complete, coherent summary.',
  keyIdeas: [{ title: 'Recurring theme', explanation: 'The explanation.', timestamp: 0 },
    { title: 'Recurring theme', explanation: 'Repeated explanation.', timestamp: 0 }],
  frameworks: [], claims: [], actionItems: [],
  highlights: [{ title: 'Opening', explanation: 'The opening.', timestamp: 0 },
    { title: 'Later', explanation: 'A later section.', timestamp: lastTime }],
})
function mockProvider(options = {}) {
  const calls = []
  let failOnce = true, malformedOnce = true
  const provider = { providerName: 'gemini', modelName: options.model ?? 'test-flash',
    analysisPolicy: { singlePassMaxChars: options.singlePassChars ?? 60_000,
      chunkChars: options.chunkChars ?? 36_000, concurrency: 1 },
    async generate(_system, raw, _signal, onRequest, output) {
      onRequest?.()
      const input = JSON.parse(raw)
      calls.push({ input, output: output?.name })
      if (input.question) return { tldr: 'A grounded answer.', keyIdeas: [], frameworks: [], claims: [], actionItems: [], highlights: [] }
      if (output?.name?.startsWith('video_section')) {
        const index = input.section?.index ?? 0
        if (options.failAt === index && failOnce) { failOnce = false; throw Object.assign(new Error('Quota reached'), { code: 'rate_limited' }) }
        if (options.malformedAt === index && malformedOnce) { malformedOnce = false; return { summary: '' } }
        const start = input.section?.start ?? input.sections?.[0]?.startSeconds ?? 0
        return { summary: `Section from ${start}. `.repeat(options.verboseSection ? 28 : 2),
          keyIdeas: [{ title: `Idea at ${start}`, explanation: 'A bounded explanation.', timestampSeconds: start }],
          claims: [], frameworks: [], actionItems: [],
          notableMoments: [{ description: 'Moment', timestampSeconds: start }] }
      }
      const sections = input.sections ?? []
      return finalAnalysis(sections.at(-1)?.startSeconds ?? 0)
    } }
  return { provider, calls }
}

test('3, 20, and 60 minute transcripts use one safe request; two hours uses sections and a merge', async () => {
  for (const minutes of [3, 20, 60, 120]) {
    const { provider, calls } = mockProvider()
    const segments = makeSegments(minutes)
    const result = await video.analyzeVideo({ videoId, title: `${minutes} minute video`, segments }, provider, new AbortController().signal)
    assert.equal(result.tldr, 'A complete, coherent summary.')
    assert.equal(result.keyIdeas.length, 1)
    if (minutes <= 60) assert.equal(calls.length, 1)
    else { assert.ok(calls.filter((call) => call.output === 'video_section').length >= 2); assert.ok(calls.length <= 8) }
  }
})

test('normalization preserves ordered content, rejects oversized input, and changes hash with captions', () => {
  const segments = makeSegments(20)
  const normalized = video.normalizeVideoTranscript(videoId, 'Title', 'Channel', [segments[1], segments[0], ...segments.slice(2)])
  assert.equal(normalized.segments.length, segments.length)
  assert.equal(normalized.durationSeconds, 1200)
  assert.match(normalized.fullText, /^\[0:00\]/)
  const changed = video.normalizeVideoTranscript(videoId, 'Title', 'Channel', [{ ...segments[0], text: 'Changed caption' }, ...segments.slice(1)])
  assert.notEqual(changed.hash, normalized.hash)
  assert.throws(() => video.normalizeVideoTranscript(videoId, 'Title', 'Channel', [{ text: 'bad', start: -1 }]))
  assert.throws(() => video.normalizeVideoTranscript(videoId, 'Title', 'Channel',
    [{ text: 'x'.repeat(1_500_001), start: 0 }]), /no partial summary/)
  assert.throws(() => video.normalizeVideoTranscript(videoId, 'Title', 'Channel', segments, 3600),
    /Captions cover only part/)
})

test('chunk boundaries keep every segment once and prefer a long pause', () => {
  const segments = [{ text: 'A'.repeat(800), start: 0, duration: 5 },
    { text: 'B'.repeat(500), start: 6, duration: 5 },
    { text: 'C'.repeat(500), start: 30, duration: 5 },
    { text: 'D'.repeat(500), start: 36, duration: 5 }]
  const chunks = video.chunkTranscript(segments, 1_700)
  assert.equal(chunks[0].end, 11)
  assert.equal(chunks[1].start, 30)
  assert.deepEqual(chunks.flatMap((chunk) => chunk.segments), segments)
  assert.equal(chunks.map((chunk) => chunk.segments.length).reduce((a, b) => a + b), segments.length)
})

test('section timestamps outside its transcript are omitted and coverage is explicit', () => {
  const chunk = video.chunkTranscript(makeSegments(3), 2_000)[0]
  const section = video.validateVideoSection({ summary: 'Valid summary',
    keyIdeas: [{ title: 'Idea', explanation: 'Detail', timestampSeconds: 50_000 }],
    claims: [], frameworks: [], actionItems: [],
    notableMoments: [{ description: 'Invented moment', timestampSeconds: 50_000 }] }, chunk)
  assert.equal(section.keyIdeas[0].timestampSeconds, undefined)
  assert.deepEqual(section.notableMoments, [])
  const chunks = video.chunkTranscript(makeSegments(20), 3_000)
  const partial = video.calculateVideoCoverage(chunks, chunks.map((_, index) => index < 2), 1200)
  assert.ok(partial.coverageRatio > 0 && partial.coverageRatio < 1)
  assert.equal(video.calculateVideoCoverage(chunks, chunks.map(() => true), 1200).coverageRatio, 1)
})

test('completed sections survive a quota failure and are reused on retry without a partial result', async () => {
  const segments = makeSegments(60)
  const { provider, calls } = mockProvider({ model: 'retry-model', singlePassChars: 3_000, chunkChars: 4_000, failAt: 3 })
  const request = { videoId, title: 'Long retry', segments }
  await assert.rejects(video.analyzeVideo(request, provider, new AbortController().signal), /no partial summary/)
  const before = calls.length
  const result = await video.analyzeVideo(request, provider, new AbortController().signal)
  assert.equal(result.tldr, 'A complete, coherent summary.')
  assert.equal(calls.slice(before).filter((call) => call.input.section?.index === 1).length, 0)
  assert.equal(calls.slice(before).filter((call) => call.input.section?.index === 2).length, 0)
})

test('malformed section is retried once; hierarchical merge reduces oversized section context', async () => {
  const previousSafe = process.env.ATREUS_VIDEO_SAFE_INPUT_TOKENS
  const previousTarget = process.env.ATREUS_VIDEO_CHUNK_TARGET_TOKENS
  process.env.ATREUS_VIDEO_SAFE_INPUT_TOKENS = '2000'
  process.env.ATREUS_VIDEO_CHUNK_TARGET_TOKENS = '1000'
  try {
    const { provider, calls } = mockProvider({ model: 'hierarchy-model', singlePassChars: 2_000,
      chunkChars: 3_000, malformedAt: 1, verboseSection: true })
    const result = await video.analyzeVideo({ videoId, title: 'Lecture', segments: makeSegments(60) },
      provider, new AbortController().signal)
    assert.equal(result.tldr, 'A complete, coherent summary.')
    assert.equal(calls.filter((call) => call.input.section?.index === 1).length, 2)
    assert.ok(calls.some((call) => call.output === 'video_section_group'))
  } finally {
    if (previousSafe === undefined) delete process.env.ATREUS_VIDEO_SAFE_INPUT_TOKENS
    else process.env.ATREUS_VIDEO_SAFE_INPUT_TOKENS = previousSafe
    if (previousTarget === undefined) delete process.env.ATREUS_VIDEO_CHUNK_TARGET_TOKENS
    else process.env.ATREUS_VIDEO_CHUNK_TARGET_TOKENS = previousTarget
  }
})

test('Ask uses cached full-video sections for broad questions and transcript retrieval for specific ones', async () => {
  const segments = makeSegments(120).map((segment, index) => index === 101
    ? { ...segment, text: 'Pricing changes are discussed in this segment.' } : segment)
  const { provider } = mockProvider({ model: 'ask-reuse-model' })
  await video.analyzeVideo({ videoId, title: 'Interview', segments }, provider, new AbortController().signal)
  const hash = video.normalizeVideoTranscript(videoId, 'Interview', undefined, segments).hash
  const identity = video.videoCacheIdentity(videoId, hash, provider)
  const cached = video.getCompleteSections(identity)
  assert.ok(cached?.length >= 2)
  const broad = { question: 'Summarize the whole interview',
    source: { kind: 'youtube', videoId, title: 'Interview', segments } }
  const broadContext = video.retrieveContext(broad, cached)
  assert.ok(broadContext.excerpts.every((excerpt) => excerpt.includes('summary')))
  assert.ok(broadContext.excerpts.length === cached.length)
  const answer = await video.answerQuestion(broad, provider, new AbortController().signal)
  assert.equal(answer.content, 'A grounded answer.')
  const specific = video.retrieveContext({ ...broad, question: 'What did the speaker say about pricing?' }, cached)
  assert.ok(specific.excerpts.some((excerpt) => excerpt.includes('Pricing changes')))
  assert.ok(specific.excerpts.length < cached.length + 1)
})
