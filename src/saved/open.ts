import { seekToTimestamp } from '../youtube/seekToTimestamp'
import type { SavedInsight } from './types'

export async function openSavedInsight(
  insight: SavedInsight,
  jumpToTimestamp: boolean,
  currentTabId?: number,
  currentVideoId?: string,
): Promise<boolean> {
  if (typeof chrome === 'undefined' || !chrome.tabs?.create) return false
  const timestamp = jumpToTimestamp && insight.source.type === 'youtube' ? insight.timestamp?.seconds : undefined
  if (timestamp !== undefined && currentTabId !== undefined && currentVideoId && currentVideoId === insight.source.videoId) {
    if (await seekToTimestamp(currentTabId, currentVideoId, timestamp)) return true
  }
  try {
    const url = new URL(insight.source.url)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return false
    if (timestamp !== undefined) url.searchParams.set('t', `${Math.floor(timestamp)}s`)
    await chrome.tabs.create({ url: url.href })
    return true
  } catch { return false }
}
