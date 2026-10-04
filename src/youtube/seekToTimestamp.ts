// This function runs in YouTube's MAIN world. Keep it self-contained.
function seekInPage(videoId: string, seconds: number): boolean {
  if (!Number.isFinite(seconds) || seconds < 0 ||
    new URL(location.href).searchParams.get('v') !== videoId) return false
  const player = document.getElementById('movie_player') as
    | (HTMLElement & { seekTo?: (time: number, allowSeekAhead: boolean) => void }) | null
  if (typeof player?.seekTo === 'function') {
    player.seekTo(seconds, true)
    return true
  }
  const video = document.querySelector('video')
  if (!video) return false
  video.currentTime = seconds
  return true
}

export async function seekToTimestamp(tabId: number, videoId: string, seconds: number): Promise<boolean> {
  if (!Number.isInteger(tabId) || !/^[\w-]{11}$/.test(videoId) ||
    !Number.isFinite(seconds) || seconds < 0) return false
  try {
    const [injection] = await chrome.scripting.executeScript({
      target: { tabId },
      world: 'MAIN',
      func: seekInPage,
      args: [videoId, seconds],
    })
    return injection?.result === true
  } catch {
    return false
  }
}
