import assert from 'node:assert/strict'
import { test } from 'node:test'
import { build } from 'esbuild'
import { fileURLToPath } from 'node:url'

async function loadTypeScriptModule(path) {
  const output = await build({ entryPoints: [fileURLToPath(new URL(path, import.meta.url))], bundle: true,
    write: false, format: 'esm', platform: 'node' })
  return import(`data:text/javascript;base64,${Buffer.from(output.outputFiles[0].text).toString('base64')}`)
}

const { getYouTubeVideoId } = await loadTypeScriptModule('../src/youtube/getVideoId.ts')
const { parseJson3Transcript, parseVttTranscript, parsePanelTranscript, normalizeSegments, parseTranscript } = await loadTypeScriptModule('../src/youtube/parseTranscript.ts')
const { readCaptionTracksInPage } = await loadTypeScriptModule('../src/youtube/playerData.ts')

test('finds watch and short-link video IDs without accepting other pages', () => {
  assert.equal(getYouTubeVideoId('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), 'dQw4w9WgXcQ')
  assert.equal(getYouTubeVideoId('https://youtu.be/dQw4w9WgXcQ?t=32'), 'dQw4w9WgXcQ')
  assert.equal(getYouTubeVideoId('https://www.youtube.com/'), undefined)
  assert.equal(getYouTubeVideoId('https://example.com/watch?v=dQw4w9WgXcQ'), undefined)
  assert.equal(getYouTubeVideoId('chrome://extensions'), undefined)
})

test('parses JSON3 timing, joins caption fragments, and removes nearby duplicate lines', () => {
  const raw = JSON.stringify({ events: [
    { tStartMs: 0, dDurationMs: 4200, segs: [{ utf8: 'Today we' }, { utf8: ' discuss captions.' }] },
    { tStartMs: 1000, dDurationMs: 3200, segs: [{ utf8: 'Today we discuss captions.' }] },
    { tStartMs: 4200, dDurationMs: 5400, segs: [{ utf8: 'The first\nimportant concept is here.' }] },
  ] })
  assert.deepEqual(parseJson3Transcript(raw), [
    { text: 'Today we discuss captions.', start: 0, duration: 4.2 },
    { text: 'The first important concept is here.', start: 4.2, duration: 5.4 },
  ])
  assert.equal(parseTranscript(raw).map((segment) => segment.text).join(' '), 'Today we discuss captions. The first important concept is here.')
})

test('keeps repeated lines when they recur later and rejects malformed data', () => {
  assert.equal(normalizeSegments([
    { text: 'Hello', start: 0, duration: 1 },
    { text: 'Hello', start: 20, duration: 1 },
  ]).length, 2)
  assert.deepEqual(parseJson3Transcript('{broken'), [])
  assert.deepEqual(parseTranscript('not captions'), [])
  assert.deepEqual(parseJson3Transcript('{"events":[null,{"tStartMs":-1,"segs":[]}]}'), [])
})

test('rejects oversized captions instead of presenting a truncated prefix', () => {
  const tooLong = JSON.stringify({ events: [{ tStartMs: 0, segs: [{ utf8: 'x'.repeat(10_001) }] }] })
  assert.deepEqual(parseJson3Transcript(tooLong), [])
  const manySegments = Array.from({ length: 50_001 }, (_, index) => ({ text: `caption ${index}`, start: index }))
  assert.deepEqual(normalizeSegments(manySegments), [])
})

test('reads a later matching player response when the first has no captions', () => {
  const previous = { window: globalThis.window, document: globalThis.document, location: globalThis.location }
  try {
    globalThis.location = { href: 'https://www.youtube.com/watch?v=KU9wIGeXD9U' }
    globalThis.document = { getElementById: () => ({ getPlayerResponse: () => ({ videoDetails: { videoId: 'KU9wIGeXD9U' } }) }) }
    globalThis.window = {
      ytInitialPlayerResponse: {
        videoDetails: { videoId: 'KU9wIGeXD9U' },
        captions: { playerCaptionsTracklistRenderer: { captionTracks: [{ baseUrl: 'https://www.youtube.com/api/timedtext?v=KU9wIGeXD9U', languageCode: 'hi', kind: 'asr' }] } },
      },
    }
    assert.deepEqual(readCaptionTracksInPage('KU9wIGeXD9U'), {
      status: 'tracks', videoId: 'KU9wIGeXD9U',
      tracks: [{ baseUrl: 'https://www.youtube.com/api/timedtext?v=KU9wIGeXD9U', languageCode: 'hi', kind: 'asr' }],
    })
    globalThis.window.ytInitialPlayerResponse.videoDetails.lengthSeconds = '7200'
    assert.equal(readCaptionTracksInPage('KU9wIGeXD9U').durationSeconds, 7200)
    assert.equal(readCaptionTracksInPage('another-video').status, 'metadata_not_found')
    globalThis.window.ytInitialPlayerResponse = { videoDetails: { videoId: 'previous-video' } }
    assert.equal(readCaptionTracksInPage('KU9wIGeXD9U').status, 'no_captions')
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete globalThis[key]
      else globalThis[key] = value
    }
  }
})

test('parses WebVTT cues, timing, markup, and adjacent duplicates', () => {
  const raw = `WEBVTT\n\n1\n00:00:00.000 --> 00:00:04.200 align:start\n<c>Today we discuss &amp; explain captions.</c>\n\n2\n00:00:01.000 --> 00:00:04.200\nToday we discuss &amp; explain captions.\n\n3\n00:00:04.200 --> 00:00:09.600\nThe first important concept is here.\n`
  const expected = [
    { text: 'Today we discuss & explain captions.', start: 0, duration: 4.2 },
    { text: 'The first important concept is here.', start: 4.2, duration: 5.4 },
  ]
  assert.deepEqual(parseVttTranscript(raw), expected)
  assert.deepEqual(parseTranscript(raw), expected)
})

test('parses modern YouTube transcript panel and legacy segments with timestamps', () => {
  const payload = JSON.stringify({ contents: [
    { transcriptSegmentViewModel: { simpleText: ' First   idea ', timestamp: '0:07' } },
    { transcriptSegmentViewModel: { simpleText: 'First idea', timestamp: '0:08' } },
    { transcriptSegmentRenderer: { snippet: { runs: [{ text: 'Second' }, { text: 'idea' }] }, startMs: '12200' } },
  ] })
  assert.deepEqual(parsePanelTranscript(payload), [
    { text: 'First idea', start: 7, duration: undefined },
    { text: 'Second idea', start: 12.2, duration: undefined },
  ])
  assert.deepEqual(parsePanelTranscript('{broken'), [])
})
