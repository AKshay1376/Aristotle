import type { SavedInsight } from '../saved/types'

export function filterSavedInsights(insights: SavedInsight[], query: string) {
  const normalized = query.trim().toLocaleLowerCase()
  if (!normalized) return insights
  return insights.filter((item) => [item.title, item.content, item.source.title,
    item.source.channel, item.source.url].some((value) => value?.toLocaleLowerCase().includes(normalized)))
}
