export type ObservedCaptionRequest = {
  url: string
  seenAt: number
}

export function observedCaptionKey(tabId: number, videoId: string): string {
  return `atreus_caption_${tabId}_${videoId}`
}

export function isFreshObservedCaption(value: unknown): value is ObservedCaptionRequest {
  if (!value || typeof value !== 'object') return false
  const request = value as Partial<ObservedCaptionRequest>
  return typeof request.url === 'string' &&
    typeof request.seenAt === 'number' &&
    Date.now() - request.seenAt < 5 * 60_000 &&
    request.seenAt <= Date.now()
}
