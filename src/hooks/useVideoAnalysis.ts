import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { CurrentPage } from '../lib/currentPage'
import type { PageContentState } from '../types/pageContent'
import type { YouTubeTranscriptState } from '../types/youtube'
import type { VideoAnalysis, VideoAnalysisState } from '../ai/types'
import { AnalysisClientError, getBackendIdentity, requestVideoAnalysis } from '../ai/client'
import { validateVideoAnalysis } from '../ai/validation'
import { getYouTubeVideoId } from '../youtube/getVideoId'
import { readSessionCache, writeSessionCache } from '../browser/sessionCache'
import { normalizeVideoTranscript, VIDEO_ANALYSIS_VERSION } from '../youtube/normalizeVideo'
import { generationIdentityFor } from '../ai/generationIdentity'

const memoryCache = new Map<string, VideoAnalysis>()
const idle: VideoAnalysisState = { status: 'idle' }
const cacheKey = (videoId: string, backend: string, hash: string) =>
  `atreus_analysis_v${VIDEO_ANALYSIS_VERSION}_${backend}_${videoId}_${hash}`

async function readCache(videoId: string, backend: string, hash: string): Promise<VideoAnalysis | undefined> {
  const key = cacheKey(videoId, backend, hash)
  const inMemory = memoryCache.get(key)
  if (inMemory) return inMemory
  try {
    const analysis = validateVideoAnalysis(await readSessionCache(key))
    if (!analysis) return undefined
    memoryCache.set(key, analysis)
    return analysis
  } catch {
    return undefined
  }
}

async function writeCache(videoId: string, backend: string, hash: string, analysis: VideoAnalysis) {
  const key = cacheKey(videoId, backend, hash)
  memoryCache.set(key, analysis)
  await writeSessionCache(key, analysis)
}

export function useVideoAnalysis(
  page: CurrentPage,
  content: PageContentState,
  transcriptState: YouTubeTranscriptState,
): { state: VideoAnalysisState; analyze: () => Promise<void> } {
  const videoId = page.status === 'connected' && page.pageType === 'youtube_video'
    ? getYouTubeVideoId(page.url) : undefined
  const transcript = transcriptState.status === 'ready' && transcriptState.videoId === videoId
    ? transcriptState.transcript : undefined
  const normalized = useMemo(() => {
    if (!videoId || !transcript) return undefined
    try { return normalizeVideoTranscript(videoId, '', undefined, transcript.segments, transcript.durationSeconds) }
    catch { return undefined }
  }, [videoId, transcript])
  const [state, setState] = useState<VideoAnalysisState>(idle)
  const requestId = useRef(0)
  const controllerRef = useRef<AbortController | null>(null)
  const inFlightRef = useRef<{ videoId: string; requestId: number } | null>(null)

  useEffect(() => {
    const currentRequest = ++requestId.current
    controllerRef.current?.abort()
    controllerRef.current = null
    inFlightRef.current = null
    setState(idle)
    const healthController = new AbortController()
    if (videoId && normalized) {
      void getBackendIdentity(healthController.signal, 'video_analysis')
        .then((backend) => readCache(videoId, backend, normalized.hash))
        .then((analysis) => {
          if (requestId.current === currentRequest && analysis) setState({ status: 'ready', videoId, analysis })
        })
        .catch(() => { /* Summarize reports server errors when clicked. */ })
    }
    return () => {
      requestId.current++
      healthController.abort()
      controllerRef.current?.abort()
    }
  }, [videoId, normalized])

  const analyze = useCallback(async () => {
    if (!videoId || page.tabId === undefined) {
      setState({ status: 'error', code: 'unsupported_page', message: 'Open a YouTube video to analyze it.' })
      return
    }
    if (!transcript) {
      const message = transcriptState.status === 'loading'
        ? 'Transcript is still loading. Try again shortly.'
        : transcriptState.status === 'unavailable' && transcriptState.reason === 'partial_captions'
          ? 'Captions cover only part of this video. No partial summary was created.'
          : 'Transcript unavailable for this video.'
      setState({ status: 'error', videoId, code: 'transcript_unavailable', message })
      return
    }
    if (!normalized) {
      setState({ status: 'error', videoId, code: 'analysis_failed',
        message: 'Transcript is incomplete, invalid, or exceeds the supported size. No partial summary was created.' })
      return
    }
    if (inFlightRef.current?.videoId === videoId || (state.status === 'loading' && state.videoId === videoId)) return

    const currentRequest = ++requestId.current
    inFlightRef.current = { videoId, requestId: currentRequest }
    controllerRef.current?.abort()
    const controller = new AbortController()
    controllerRef.current = controller
    setState({ status: 'loading', videoId })

    try {
      const backend = await getBackendIdentity(controller.signal, 'video_analysis')
      const cached = await readCache(videoId, backend, normalized.hash)
      if (controller.signal.aborted || requestId.current !== currentRequest) return
      if (cached) {
        setState({ status: 'ready', videoId, analysis: cached })
        return
      }
      const youtube = content.status === 'ready' && content.content?.youtube?.videoId === videoId
        ? content.content.youtube : undefined
      const analysis = await requestVideoAnalysis({
        videoId,
        title: youtube?.title || page.title,
        channel: youtube?.channel,
        description: youtube?.description,
        segments: normalized.segments,
        durationSeconds: normalized.durationSeconds,
      }, controller.signal, (progress) => {
        if (!controller.signal.aborted && requestId.current === currentRequest)
          setState({ status: 'loading', videoId, progress })
      })
      if (controller.signal.aborted || requestId.current !== currentRequest) return
      await writeCache(videoId, generationIdentityFor(analysis, backend), normalized.hash, analysis)
      if (controller.signal.aborted || requestId.current !== currentRequest) return
      setState({ status: 'ready', videoId, analysis })
    } catch (error) {
      if (controller.signal.aborted || requestId.current !== currentRequest) return
      const failure = error instanceof AnalysisClientError
        ? error : new AnalysisClientError('network_error', 'Could not complete video analysis.')
      setState({ status: 'error', videoId, code: failure.code, message: failure.message })
    } finally {
      if (inFlightRef.current?.requestId === currentRequest) inFlightRef.current = null
    }
  }, [videoId, page.tabId, page.title, content, transcript, normalized, transcriptState.status, state.status, state])

  const visibleState = !videoId
    ? state.status === 'error' && !state.videoId ? state : idle
    : 'videoId' in state && state.videoId === videoId ? state : idle
  return { state: visibleState, analyze }
}
