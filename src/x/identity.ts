import type { XThreadDocument } from './types'

export function getXPostId(value: string): string | undefined {
  try {
    const url = new URL(value)
    if (!['x.com', 'twitter.com'].some((domain) => url.hostname === domain || url.hostname.endsWith(`.${domain}`))) return undefined
    return /^\/[A-Za-z0-9_]+\/status\/(\d{5,25})(?:\/|$)/.exec(url.pathname)?.[1]
  } catch { return undefined }
}

export function xSourceIdentity(value: string): string | undefined {
  const id = getXPostId(value)
  return id ? `x:${id}` : undefined
}

export function xContentIdentity(document: XThreadDocument): string {
  let hash = 2166136261
  for (const char of `${document.authorHandle || ''}|${document.partial}|${document.combinedText}`) {
    hash ^= char.charCodeAt(0); hash = Math.imul(hash, 16777619)
  }
  return `x:${document.rootPostId}:${(hash >>> 0).toString(16)}`
}
