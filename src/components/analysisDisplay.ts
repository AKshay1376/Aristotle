import type { VideoAnalysis } from '../ai/types'

export type DisplayInsight = {
  heading: string
  body?: string
  timestamp?: number
}

export const clean = (value: unknown): string =>
  typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : ''

export function uniqueInsights<T>(
  items: T[],
  headingOf: (item: T) => unknown,
  bodyOf: (item: T) => unknown,
  requireBody: boolean,
): DisplayInsight[] {
  const seen = new Set<string>()
  const output: DisplayInsight[] = []
  for (const item of items) {
    const heading = clean(headingOf(item))
    const body = clean(bodyOf(item))
    if (!heading || (requireBody && !body)) continue
    const key = heading.toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
    if (!key || seen.has(key)) continue
    seen.add(key)
    const timestamp = item !== null && typeof item === 'object' && 'timestamp' in item
      ? (item as { timestamp?: unknown }).timestamp : undefined
    output.push({
      heading,
      ...(body ? { body } : {}),
      ...(typeof timestamp === 'number' && Number.isFinite(timestamp) && timestamp >= 0 ? { timestamp } : {}),
    })
  }
  return output
}

export function prepareAnalysisDisplay(analysis: VideoAnalysis) {
  return {
    tldr: clean(analysis.tldr),
    keyIdeas: uniqueInsights(analysis.keyIdeas, (item) => item.title, (item) => item.explanation, true),
    frameworks: uniqueInsights(analysis.frameworks, (item) => item.name, (item) => item.explanation, true),
    claims: uniqueInsights(analysis.claims, (item) => item.claim, (item) => item.context, false),
    actionItems: uniqueInsights(analysis.actionItems, (item) => item.action, (item) => item.reason, false),
    highlights: uniqueInsights(analysis.highlights, (item) => item.title, (item) => item.explanation, true),
  }
}
