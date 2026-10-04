const isDomain = (hostname: string, domain: string) =>
  hostname === domain || hostname.endsWith(`.${domain}`)

export function getYouTubeVideoId(rawUrl: string): string | undefined {
  try {
    const url = new URL(rawUrl)
    const hostname = url.hostname.toLowerCase()
    let videoId: string | undefined

    if (isDomain(hostname, 'youtube.com') && url.pathname === '/watch') {
      videoId = url.searchParams.get('v') || undefined
    } else if (isDomain(hostname, 'youtu.be')) {
      videoId = url.pathname.split('/').filter(Boolean)[0]
    }

    return videoId && /^[A-Za-z0-9_-]{11}$/.test(videoId) ? videoId : undefined
  } catch {
    return undefined
  }
}
