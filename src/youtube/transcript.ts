import type { TranscriptFailureReason, YouTubeTranscript } from '../types/youtube'
import { parsePanelTranscript, parseTranscript } from './parseTranscript'
import { readCaptionTracksInPage, type CaptionTrack, type PlayerCaptionSnapshot } from './playerData'
import { isFreshObservedCaption, observedCaptionKey } from './observedCaptions'
import { fetchPanelInPage } from './panelTranscript'

export type TranscriptResult =
  | { status: 'ready'; transcript: YouTubeTranscript }
  | { status: 'unavailable'; reason: TranscriptFailureReason }

type CaptionFetchResult = { status?: number; body?: string; error?: string }

// Chrome serializes this function into YouTube's MAIN world. Keep it self-contained.
async function fetchCaptionInPage(rawUrl: string, expectedVideoId: string): Promise<CaptionFetchResult> {
  try {
    const url = new URL(rawUrl)
    const host = url.hostname.toLowerCase()
    if (url.protocol !== 'https:' ||
      (host !== 'youtube.com' && !host.endsWith('.youtube.com')) ||
      url.pathname !== '/api/timedtext') return { error: 'invalid_caption_url' }
    if (new URL(location.href).searchParams.get('v') !== expectedVideoId) return { error: 'video_changed' }

    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 8_000)
    try {
      const response = await fetch(url.href, { credentials: 'include', signal: controller.signal })
      if (!response.ok) return { status: response.status, error: 'http_error' }
      const length = Number(response.headers.get('content-length'))
      if (Number.isFinite(length) && length > 8_000_000) return { status: response.status, error: 'caption_too_large' }
      const body = await response.text()
      if (body.length > 8_000_000) return { status: response.status, error: 'caption_too_large' }
      if (new URL(location.href).searchParams.get('v') !== expectedVideoId) {
        return { status: response.status, error: 'video_changed' }
      }
      return { status: response.status, body }
    } finally {
      clearTimeout(timeout)
    }
  } catch (error) {
    return { error: error instanceof Error ? error.name : 'fetch_error' }
  }
}

const debug = import.meta.env.DEV || import.meta.env.VITE_ATREUS_DEBUG === 'true'
function log(message: string, details?: unknown) {
  if (debug) console.debug('[Aristotle transcript]', message, details ?? '')
}

function isYouTubeCaptionUrl(rawUrl: string): URL | undefined {
  try {
    const url = new URL(rawUrl)
    const host = url.hostname.toLowerCase()
    if (url.protocol !== 'https:' ||
      (host !== 'youtube.com' && !host.endsWith('.youtube.com')) ||
      url.pathname !== '/api/timedtext') return undefined
    return url
  } catch {
    return undefined
  }
}

async function getCaptionSnapshot(tabId: number, videoId: string): Promise<PlayerCaptionSnapshot> {
  const [injection] = await chrome.scripting.executeScript({
    target: { tabId },
    world: 'MAIN',
    func: readCaptionTracksInPage,
    args: [videoId],
  })
  return injection?.result ?? { status: 'metadata_not_found', tracks: [] }
}

async function getObservedCaptionTrack(tabId: number, videoId: string): Promise<CaptionTrack | undefined> {
  try {
    const key = observedCaptionKey(tabId, videoId)
    const stored = (await chrome.storage.session.get(key))[key]
    if (!isFreshObservedCaption(stored)) return undefined
    const url = isYouTubeCaptionUrl(stored.url)
    if (!url || url.searchParams.get('v') !== videoId) return undefined
    return { baseUrl: url.href, languageCode: url.searchParams.get('lang') ?? undefined, kind: url.searchParams.get('kind') ?? undefined }
  } catch {
    return undefined
  }
}

function rankTracks(tracks: CaptionTrack[]): CaptionTrack[] {
  const preferred = navigator.language.toLowerCase().split('-')[0]
  const score = (track: CaptionTrack) => {
    const language = track.languageCode?.toLowerCase() || ''
    return (language.startsWith(preferred) ? 4 : 0) +
      (language.startsWith('en') ? 2 : 0) +
      (track.kind === 'asr' ? 0 : 1)
  }
  return [...tracks].sort((a, b) => score(b) - score(a))
}

function coversLongVideo(segments: { start: number; duration?: number }[], durationSeconds?: number): boolean {
  if (!durationSeconds || durationSeconds < 1_200) return true
  const last = segments.at(-1)
  return Boolean(last && last.start + (last.duration ?? 0) >= durationSeconds * 0.8)
}

async function wait(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return
  await new Promise<void>((resolve) => {
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    const onAbort = () => { clearTimeout(timer); resolve() }
    signal.addEventListener('abort', onAbort, { once: true })
  })
}

async function fetchCaption(tabId: number, videoId: string, url: URL, signal: AbortSignal): Promise<CaptionFetchResult> {
  if (signal.aborted) return { error: 'aborted' }
  try {
    const [injection] = await chrome.scripting.executeScript({
      target: { tabId },
      world: 'MAIN',
      func: fetchCaptionInPage,
      args: [url.href, videoId],
    })
    return signal.aborted ? { error: 'aborted' } : injection?.result ?? { error: 'no_fetch_result' }
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'injection_failed' }
  }
}

export async function getYouTubeTranscript(tabId: number, videoId: string, signal: AbortSignal): Promise<TranscriptResult> {
  log('video ID', videoId)
  let snapshot: PlayerCaptionSnapshot = { status: 'metadata_not_found', tracks: [] }
  let lastLookupError: string | undefined

  // YouTube often mounts the player after its SPA URL has already changed.
  for (let attempt = 0; attempt < 6 && !signal.aborted; attempt++) {
    try {
      snapshot = await getCaptionSnapshot(tabId, videoId)
      log('caption tracks found', {
        attempt: attempt + 1,
        status: snapshot.status,
        count: snapshot.tracks.length,
        tracks: snapshot.tracks.map((track) => ({ language: track.languageCode, kind: track.kind })),
      })
      if (snapshot.status === 'tracks') break
    } catch (error) {
      lastLookupError = error instanceof Error ? error.message : 'metadata_injection_failed'
      log('metadata lookup error', lastLookupError)
    }
    if (attempt < 5) await wait(700, signal)
  }

  if (signal.aborted) return { status: 'unavailable', reason: 'metadata_not_found' }
  const observed = await getObservedCaptionTrack(tabId, videoId)
  if (observed) log('observed player caption request', { language: observed.languageCode, kind: observed.kind })
  const preferredTrack = rankTracks(snapshot.tracks)[0] ?? observed
  if (preferredTrack) log('selected caption track', { language: preferredTrack.languageCode, kind: preferredTrack.kind })

  let panelFailureReason: TranscriptFailureReason | undefined
  try {
    const [injection] = await chrome.scripting.executeScript({
      target: { tabId },
      world: 'MAIN',
      func: fetchPanelInPage,
      args: [videoId],
    })
    if (signal.aborted) return { status: 'unavailable', reason: 'fetch_failed' }
    const panel = injection?.result
    log('panel fetch status', { status: panel?.status, bodyLength: panel?.body?.length ?? 0, error: panel?.error })
    if (panel?.body) {
      const segments = parsePanelTranscript(panel.body)
      log('panel parsing result', { segments: segments.length })
      if (segments.length && coversLongVideo(segments, snapshot.durationSeconds)) {
        return {
          status: 'ready',
          transcript: {
            videoId,
            language: preferredTrack?.languageCode,
            isAutoGenerated: preferredTrack ? preferredTrack.kind === 'asr' : undefined,
            segments,
            fullText: segments.map((segment) => segment.text).join(' '),
            durationSeconds: snapshot.durationSeconds,
          },
        }
      }
      panelFailureReason = segments.length ? 'partial_captions' :
        snapshot.status === 'no_captions' ? 'no_captions' : 'parsing_failed'
    } else {
      panelFailureReason = panel?.error === 'innertube_context_missing' ? 'metadata_not_found' : 'fetch_failed'
    }
  } catch (error) {
    panelFailureReason = 'fetch_failed'
    log('panel fetch error', error instanceof Error ? error.message : 'injection_failed')
  }

  if (snapshot.status !== 'tracks' && !observed) {
    const reason = snapshot.status === 'no_captions' && panelFailureReason === 'no_captions'
      ? 'no_captions'
      : panelFailureReason ?? (snapshot.status === 'no_captions' ? 'no_captions' : 'metadata_not_found')
    log('error reason', { reason, detail: lastLookupError })
    return { status: 'unavailable', reason }
  }

  let anyBody = false
  let partialCaptions = panelFailureReason === 'partial_captions'
  const tracks = observed
    ? [observed, ...rankTracks(snapshot.tracks).filter((track) => track.baseUrl !== observed.baseUrl)]
    : rankTracks(snapshot.tracks)
  const fallbackDeadline = Date.now() + 30_000
  for (const track of tracks.slice(0, 5)) {
    if (signal.aborted) return { status: 'unavailable', reason: 'fetch_failed' }
    if (Date.now() > fallbackDeadline) break
    const baseUrl = isYouTubeCaptionUrl(track.baseUrl)
    if (!baseUrl) {
      log('selected caption track rejected', { language: track.languageCode, kind: track.kind })
      continue
    }
    log('selected caption track', { language: track.languageCode, kind: track.kind })
    for (const format of ['json3', 'vtt', 'base'] as const) {
      if (Date.now() > fallbackDeadline) break
      const url = new URL(baseUrl.href)
      if (format === 'base') url.searchParams.delete('fmt')
      else url.searchParams.set('fmt', format)
      const fetched = await fetchCaption(tabId, videoId, url, signal)
      if (signal.aborted) return { status: 'unavailable', reason: 'fetch_failed' }
      log('fetch status', { format, status: fetched.status, bodyLength: fetched.body?.length ?? 0, error: fetched.error })
      if (!fetched.body) continue
      anyBody = true
      const segments = parseTranscript(fetched.body)
      log('parsing result', { format, segments: segments.length })
      if (!segments.length) continue
      if (!coversLongVideo(segments, snapshot.durationSeconds)) { partialCaptions = true; continue }
      return {
        status: 'ready',
        transcript: {
          videoId,
          language: track.languageCode,
          isAutoGenerated: track.kind === 'asr',
          segments,
          fullText: segments.map((segment) => segment.text).join(' '),
          durationSeconds: snapshot.durationSeconds,
        },
      }
    }
  }

  const reason: TranscriptFailureReason = partialCaptions ? 'partial_captions' :
    anyBody || panelFailureReason === 'parsing_failed' ? 'parsing_failed' : 'fetch_failed'
  log('error reason', reason)
  return { status: 'unavailable', reason }
}
