export type PanelFetchResult = { status?: number; body?: string; error?: string }

// Chrome serializes this function into YouTube's MAIN world. Keep it self-contained.
export async function fetchPanelInPage(videoId: string): Promise<PanelFetchResult> {
  try {
    if (!/^[\w-]{11}$/.test(videoId) ||
      (location.hostname !== 'youtube.com' && !location.hostname.endsWith('.youtube.com')) ||
      new URL(location.href).searchParams.get('v') !== videoId) return { error: 'video_changed' }

    type PageConfig = { get?: (key: string) => unknown; data_?: Record<string, unknown> }
    const config = (window as Window & { ytcfg?: PageConfig }).ytcfg
    const configValue = (key: string) => config?.get?.(key) ?? config?.data_?.[key]
    const apiKey = configValue('INNERTUBE_API_KEY')
    const context = configValue('INNERTUBE_CONTEXT') as { client?: { clientVersion?: string; visitorData?: string } } | undefined
    if (typeof apiKey !== 'string' || !context?.client) return { error: 'innertube_context_missing' }

    const params = btoa('\xAA\x09\x0F\x0A\x0B' + videoId + '\x18\x02')
      .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
    const endpoint = new URL('/youtubei/v1/get_panel', location.origin)
    endpoint.searchParams.set('prettyPrint', 'false')
    endpoint.searchParams.set('key', apiKey)
    const body = JSON.stringify({ context, panelId: 'PAmodern_transcript_view', params })
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'X-Youtube-Client-Name': '1',
      'X-Youtube-Client-Version': context.client.clientVersion ?? '',
      'X-Goog-Visitor-Id': context.client.visitorData ?? '',
      'X-Origin': location.origin,
    }

    const cookieValue = (name: string) => document.cookie.split(';')
      .map((part) => part.trim())
      .find((part) => part.startsWith(name + '='))?.slice(name.length + 1)
    const sid = cookieValue('SAPISID') || cookieValue('__Secure-3PAPISID')
    const secureSid = cookieValue('__Secure-3PAPISID')
    const sha1 = async (value: string) => {
      const hash = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(value))
      return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('')
    }
    const authorization = async (dual: boolean) => {
      if (!sid) return undefined
      const time = Math.floor(Date.now() / 1_000)
      const primary = await sha1(`${time} ${sid} ${location.origin}`)
      let value = `SAPISIDHASH ${time}_${primary}${dual ? '_u' : ''}`
      if (dual && secureSid) value += ` SAPISID3PHASH ${time}_${await sha1(`${time} ${secureSid} ${location.origin}`)}_u`
      return value
    }

    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 10_000)
    try {
      const request = async (dual: boolean) => {
        const auth = await authorization(dual)
        return fetch(endpoint.href, {
          method: 'POST',
          credentials: 'include',
          headers: auth ? { ...headers, Authorization: auth, 'X-Goog-AuthUser': '0' } : headers,
          body,
          signal: controller.signal,
          redirect: 'error',
        })
      }
      let response = await request(false)
      if (response.status === 401 && sid) response = await request(true)
      if (!response.ok) return { status: response.status, error: 'panel_http_error' }
      const length = Number(response.headers.get('content-length'))
      if (Number.isFinite(length) && length > 8_000_000) return { status: response.status, error: 'panel_too_large' }
      const text = await response.text()
      if (text.length > 8_000_000) return { status: response.status, error: 'panel_too_large' }
      if (new URL(location.href).searchParams.get('v') !== videoId) return { status: response.status, error: 'video_changed' }
      return { status: response.status, body: text }
    } finally {
      clearTimeout(timeout)
    }
  } catch (error) {
    return { error: error instanceof Error ? error.name : 'panel_fetch_error' }
  }
}
