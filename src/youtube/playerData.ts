export type CaptionTrack = {
  baseUrl: string
  languageCode?: string
  kind?: string
}

export type PlayerCaptionSnapshot = {
  status: 'tracks' | 'no_captions' | 'metadata_not_found'
  videoId?: string
  durationSeconds?: number
  tracks: CaptionTrack[]
}

// Chrome serializes this function into YouTube's MAIN world. Keep it self-contained.
export function readCaptionTracksInPage(expectedVideoId: string): PlayerCaptionSnapshot {
  type PlayerResponse = {
    videoDetails?: { videoId?: string; lengthSeconds?: string }
    captions?: { playerCaptionsTracklistRenderer?: { captionTracks?: CaptionTrack[] } }
  }
  type YouTubePlayer = HTMLElement & {
    getPlayerResponse?: () => PlayerResponse | string
    getVideoData?: () => { video_id?: string }
  }
  type YouTubeWindow = Window & {
    ytInitialPlayerResponse?: PlayerResponse
    ytplayer?: { config?: { args?: { player_response?: string } } }
  }

  const missing: PlayerCaptionSnapshot = { status: 'metadata_not_found', tracks: [] }
  try {
    if (new URL(location.href).searchParams.get('v') !== expectedVideoId) return missing
  } catch {
    return missing
  }

  const player = document.getElementById('movie_player') as YouTubePlayer | null
  const youtubeWindow = window as YouTubeWindow
  const candidates: { response: unknown; fromPlayer: boolean }[] = []

  try { candidates.push({ response: player?.getPlayerResponse?.(), fromPlayer: true }) } catch { /* Player may still be starting. */ }
  candidates.push({ response: youtubeWindow.ytInitialPlayerResponse, fromPlayer: false })
  candidates.push({ response: youtubeWindow.ytplayer?.config?.args?.player_response, fromPlayer: false })

  let matchedResponse = false
  let durationSeconds: number | undefined
  for (const candidate of candidates) {
    if (!candidate.response) continue
    try {
      const response = (typeof candidate.response === 'string' ? JSON.parse(candidate.response) : candidate.response) as PlayerResponse
      // Global player responses can remain stale after a YouTube SPA navigation.
      const videoId = response.videoDetails?.videoId || (candidate.fromPlayer ? player?.getVideoData?.()?.video_id : undefined)
      if (videoId !== expectedVideoId) continue
      matchedResponse = true
      const duration = Number(response.videoDetails?.lengthSeconds)
      if (Number.isFinite(duration) && duration > 0) durationSeconds = duration
      const tracks = response.captions?.playerCaptionsTracklistRenderer?.captionTracks
      if (!Array.isArray(tracks) || tracks.length === 0) continue
      const validTracks = tracks.slice(0, 20)
        .filter((track) => typeof track?.baseUrl === 'string')
        .map((track) => ({ baseUrl: track.baseUrl, languageCode: track.languageCode, kind: track.kind }))
      if (validTracks.length) return { status: 'tracks', videoId, tracks: validTracks,
        ...(durationSeconds === undefined ? {} : { durationSeconds }) }
    } catch { /* Try the next player response source. */ }
  }

  return matchedResponse
    ? { status: 'no_captions', videoId: expectedVideoId, tracks: [],
        ...(durationSeconds === undefined ? {} : { durationSeconds }) }
    : missing
}
