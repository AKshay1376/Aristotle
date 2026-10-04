import assert from 'node:assert/strict'
import { test } from 'node:test'
import { build } from 'esbuild'
import { fileURLToPath } from 'node:url'

async function loadTypeScriptModule(path) {
  const output = await build({ entryPoints: [fileURLToPath(new URL(path, import.meta.url))], bundle: true,
    write: false, format: 'esm', platform: 'node' })
  return import(`data:text/javascript;base64,${Buffer.from(output.outputFiles[0].text).toString('base64')}`)
}

const { validateVideoAnalysis, validateAnalyzeVideoRequest } = await loadTypeScriptModule('../src/ai/validation.ts')
const { chunkTranscript, formatTimestamp } = await loadTypeScriptModule('../src/ai/chunking.ts')
const { seekToTimestamp } = await loadTypeScriptModule('../src/youtube/seekToTimestamp.ts')

const { analyzeVideo, salvageVideoAnalysis } = await loadTypeScriptModule('../server/analysis.ts')

const goodAnalysis = {
  tldr: 'A concise video summary.',
  keyIdeas: [{ title: 'Core idea', explanation: 'Evidence from the video.', timestamp: 75 }],
  frameworks: [],
  claims: [{ claim: 'The speaker claims a result.', context: null, timestamp: null }],
  actionItems: [],
  highlights: [{ title: 'Opening', explanation: 'The premise.', timestamp: 0 }],
}

test('validates structured analysis and rejects missing fields or invalid timestamps', () => {
  const validated = validateVideoAnalysis(goodAnalysis, 120)
  assert.equal(validated.keyIdeas[0].timestamp, 75)
  assert.equal(validated.claims[0].timestamp, undefined)
  assert.equal(validateVideoAnalysis({ ...goodAnalysis, highlights: undefined }), undefined)
  assert.equal(validateVideoAnalysis({ ...goodAnalysis, highlights: [{ ...goodAnalysis.highlights[0], timestamp: -2 }] }), undefined)
  assert.equal(validateVideoAnalysis({ ...goodAnalysis, keyIdeas: [{ ...goodAnalysis.keyIdeas[0], timestamp: 500 }] }, 120), undefined)
})

test('keeps valid video insights when a model returns a few empty entries or invalid references', async () => {
  const raw = {
    ...goodAnalysis,
    keyIdeas: [goodAnalysis.keyIdeas[0], { title: '', explanation: 'No title', timestamp: 9 },
      { title: 'Another idea', explanation: 'Useful detail', timestamp: 10_000 }],
    highlights: [goodAnalysis.highlights[0], { title: 'Invented time', explanation: 'Too late', timestamp: 10_000 },
      { title: 'Blank detail', explanation: '', timestamp: 20 }],
  }
  assert.equal(validateVideoAnalysis(raw, 120), undefined)
  const recovered = salvageVideoAnalysis(raw, 120)
  assert.equal(recovered?.keyIdeas.length, 2)
  assert.equal(recovered?.keyIdeas[1].timestamp, undefined)
  assert.deepEqual(recovered?.highlights, [{ title: 'Opening', explanation: 'The premise.', timestamp: 0 }])
  assert.equal(salvageVideoAnalysis({ ...raw, frameworks: undefined }, 120), undefined)
  const provider = { providerName: 'gemini', modelName: 'test-model',
    analysisPolicy: { singlePassMaxChars: 10_000, chunkChars: 5_000, concurrency: 1 },
    async generate() { return raw } }
  const result = await analyzeVideo({ videoId: 'KU9wIGeXD9U', title: 'Short video',
    segments: [{ text: 'A short spoken line', start: 0, duration: 120 }] }, provider, new AbortController().signal)
  assert.equal(result.keyIdeas.length, 2)
  assert.equal(result.highlights.length, 1)
})

test('validates transcript requests without accepting arbitrary or oversized data', () => {
  const valid = {
    videoId: 'KU9wIGeXD9U', title: 'A video', channel: 'A channel',
    segments: [{ text: 'First sentence', start: 7, duration: 3 }],
  }
  assert.equal(validateAnalyzeVideoRequest(valid)?.segments[0].start, 7)
  assert.equal(validateAnalyzeVideoRequest({ ...valid, videoId: 'bad' }), undefined)
  assert.equal(validateAnalyzeVideoRequest({ ...valid, segments: [] }), undefined)
  assert.equal(validateAnalyzeVideoRequest({ ...valid, segments: [{ text: 'x'.repeat(10001), start: 0 }] }), undefined)
})

test('chunks a long transcript without losing segment text or original timestamps', () => {
  const segments = Array.from({ length: 12 }, (_, index) => ({
    text: `line-${index} ${'content '.repeat(30)}`,
    start: index * 35,
    duration: 5,
  }))
  const chunks = chunkTranscript(segments, 1500)
  assert.ok(chunks.length > 1)
  assert.equal(chunks[0].start, 0)
  assert.equal(chunks.at(-1).end, 390)
  for (const segment of segments) {
    assert.equal(chunks.filter((chunk) => chunk.text.includes(segment.text.trim())).length, 1)
    assert.ok(chunks.some((chunk) => chunk.text.includes(`[${formatTimestamp(segment.start)}]`)))
  }
  assert.equal(formatTimestamp(3661), '1:01:01')
})

test('Gemini analyzes a typical ten-minute video in one request', async () => {
  const segments = Array.from({ length: 60 }, (_, index) => ({
    text: `line-${index} ${'spoken content '.repeat(12)}`,
    start: index * 10,
    duration: 8,
  }))
  const calls = []
  let requests = 0
  const provider = {
    providerName: 'gemini', modelName: 'gemini-3.5-flash-lite',
    analysisPolicy: { singlePassMaxChars: 450_000, chunkChars: 225_000, concurrency: 1 },
    async generate(_system, input, _signal, onRequest) {
      onRequest?.()
      requests++
      calls.push(JSON.parse(input))
      return goodAnalysis
    },
  }
  const result = await analyzeVideo({ videoId: 'KU9wIGeXD9U', title: 'Ten minute video', segments }, provider, new AbortController().signal)
  assert.equal(requests, 1)
  assert.equal(result.tldr, goodAnalysis.tldr)
  assert.match(calls[0].task, /complete timestamped video transcript/)
  assert.ok(calls[0].transcript.includes('[9:50] line-59'))
})

test('Gemini uses large sequential chunks only beyond its single-pass limit', async () => {
  const segments = Array.from({ length: 12 }, (_, index) => ({
    text: `line-${index} ${'spoken content '.repeat(40)}`,
    start: index * 30,
    duration: 10,
  }))
  const sectionChunks = chunkTranscript(segments, 1_800)
  const calls = []
  let active = 0
  let maxActive = 0
  const provider = {
    providerName: 'gemini', modelName: 'gemini-3.5-flash-lite',
    analysisPolicy: { singlePassMaxChars: 2_000, chunkChars: 1_800, concurrency: 1 },
    async generate(_system, input, _signal, onRequest, output) {
      onRequest?.()
      active++
      maxActive = Math.max(maxActive, active)
      calls.push(JSON.parse(input))
      await new Promise((done) => setTimeout(done, 1))
      active--
      if (output?.name?.startsWith('video_section')) {
        const payload = JSON.parse(input)
        return { summary: 'A compact section summary.', keyIdeas: [], claims: [], frameworks: [],
          actionItems: [], notableMoments: [{ description: 'A grounded moment',
            timestampSeconds: payload.section?.start ?? payload.sections?.[0]?.startSeconds ?? 0 }] }
      }
      return goodAnalysis
    },
  }
  await analyzeVideo({ videoId: 'KU9wIGeXD9U', title: 'Long video', segments }, provider, new AbortController().signal)
  assert.ok(calls.length >= sectionChunks.length + 1)
  assert.ok(calls.length <= sectionChunks.length + 3)
  assert.equal(maxActive, 1)
  const sectionText = calls.filter((call) => call.section).map((call) => call.transcript).join('\n')
  for (const segment of segments) {
    assert.equal(sectionText.split(segment.text.trim()).length - 1, 1)
    assert.ok(sectionText.includes(`[${formatTimestamp(segment.start)}]`))
  }
})

test('seeks the active YouTube player without navigating and rejects a different video', async () => {
  const previous = { chrome: globalThis.chrome, location: globalThis.location, document: globalThis.document }
  const seeks = []
  try {
    globalThis.location = { href: 'https://www.youtube.com/watch?v=KU9wIGeXD9U' }
    globalThis.document = { getElementById: () => ({ seekTo: (seconds, ahead) => seeks.push([seconds, ahead]) }) }
    globalThis.chrome = { scripting: { executeScript: async ({ func, args }) => [{ result: func(...args) }] } }
    assert.equal(await seekToTimestamp(4, 'KU9wIGeXD9U', 761), true)
    assert.deepEqual(seeks, [[761, true]])
    assert.equal(await seekToTimestamp(4, 'dQw4w9WgXcQ', 761), false)
    assert.equal(seeks.length, 1)
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete globalThis[key]
      else globalThis[key] = value
    }
  }
})
