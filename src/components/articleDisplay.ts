import type { ArticleAnalysis } from '../article/types'

type Item = { heading: string; body?: string; section?: string }
const clean = (value: string | undefined) => (value || '').replace(/\s+/g, ' ').trim()
function unique(items: Item[]): Item[] {
  const seen = new Set<string>()
  return items.filter((item) => {
    item.heading = clean(item.heading)
    item.body = clean(item.body) || undefined
    const key = item.heading.toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
    if (!key || seen.has(key)) return false
    seen.add(key)
    return true
  })
}

export function prepareArticleDisplay(value: ArticleAnalysis) {
  return {
    tldr: clean(value.tldr), coreThesis: clean(value.coreThesis),
    keyIdeas: unique(value.keyIdeas.map((item) => ({ heading: item.title, body: item.explanation, section: item.section }))),
    arguments: unique(value.arguments.map((item) => ({ heading: item.claim,
      body: [item.reasoning, item.evidence ? `Evidence: ${item.evidence}` : undefined].filter(Boolean).join(' '), section: item.section }))),
    frameworks: unique(value.frameworks.map((item) => ({ heading: item.name, body: item.explanation, section: item.section }))),
    examples: unique(value.examples.map((item) => ({ heading: item.title || item.explanation, body: item.title ? item.explanation : undefined, section: item.section }))),
    actionItems: unique(value.actionItems.map((item) => ({ heading: item.action, body: item.reason, section: item.section }))),
    questionsOrCaveats: unique(value.questionsOrCaveats.map((item) => ({ heading: item.title, body: item.explanation, section: item.section }))),
  }
}
