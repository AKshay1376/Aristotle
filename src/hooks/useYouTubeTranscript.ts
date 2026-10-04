import { useEffect, useRef, useState } from 'react'
import type { CurrentPage } from '../lib/currentPage'
import type { YouTubeTranscriptState } from '../types/youtube'
import { getYouTubeVideoId } from '../youtube/getVideoId'
import { getYouTubeTranscript } from '../youtube/transcript'
import { observedCaptionKey } from '../youtube/observedCaptions'

const idle: YouTubeTranscriptState = { status: 'idle' }

export function useYouTubeTranscript(page: CurrentPage): YouTubeTranscriptState {
  const videoId = page.status === 'connected' && page.pageType === 'youtube_video'
    ? getYouTubeVideoId(page.url)
    : undefined
  const [state, setState] = useState<YouTubeTranscriptState>(idle)
  const [captionRevision, setCaptionRevision] = useState(0)
  const stateRef = useRef(state)
  stateRef.current = state

  useEffect(() => {
    if (!videoId || page.tabId === undefined || typeof chrome === 'undefined' || !chrome.storage) return
    const key = observedCaptionKey(page.tabId, videoId)
    const onStorageChanged = (changes: { [key: string]: chrome.storage.StorageChange }, area: string) => {
      if (area !== 'session' || !changes[key]) return
      const current = stateRef.current
      if (current.status === 'ready' && current.videoId === videoId) return
      setCaptionRevision((revision) => revision + 1)
    }
    chrome.storage.onChanged.addListener(onStorageChanged)
    return () => chrome.storage.onChanged.removeListener(onStorageChanged)
  }, [page.tabId, videoId])

  useEffect(() => {
    if (!videoId || page.tabId === undefined || typeof chrome === 'undefined') {
      setState(idle)
      return
    }

    const controller = new AbortController()
    const tabId = page.tabId
    setState({ status: 'loading', videoId })

    void getYouTubeTranscript(tabId, videoId, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return
        setState(result.status === 'ready'
          ? { status: 'ready', videoId, transcript: result.transcript }
          : { status: 'unavailable', videoId, reason: result.reason })
      })
      .catch(() => {
        if (!controller.signal.aborted) setState({ status: 'unavailable', videoId, reason: 'fetch_failed' })
      })

    return () => controller.abort()
  }, [page.tabId, videoId, captionRevision])

  // Hide the previous video's transcript immediately, before the effect runs.
  if (!videoId) return idle
  return 'videoId' in state && state.videoId === videoId
    ? state
    : { status: 'loading', videoId }
}
