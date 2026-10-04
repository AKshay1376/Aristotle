import type { XAnalysis, XThreadDocument } from '../x/types'

type Item = { heading: string; body?: string; postId?: string }
const clean = (value: string | undefined) => (value || '').replace(/\s+/g, ' ').trim()
function unique(items: Item[], document: XThreadDocument): Item[] {
  const seen = new Set<string>()
  return items.filter((item) => {
    item.heading = clean(item.heading); item.body = clean(item.body) || undefined
    if (!document.posts.some((post) => post.id === item.postId)) item.postId = undefined
    const key = item.heading.toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
    if (!key || seen.has(key)) return false
    seen.add(key); return true
  })
}
export function prepareXDisplay(value: XAnalysis, document: XThreadDocument) {
  return { tldr: clean(value.tldr), mainArgument: clean(value.mainArgument),
    keyIdeas: unique(value.keyIdeas.map((item) => ({ heading: item.title, body: item.explanation, postId: item.postId })), document),
    claims: unique(value.claims.map((item) => ({ heading: item.claim, body: item.context, postId: item.postId })), document),
    frameworks: unique(value.frameworks.map((item) => ({ heading: item.name, body: item.explanation, postId: item.postId })), document),
    examples: unique(value.examples.map((item) => ({ heading: item.title || item.explanation,
      body: item.title ? item.explanation : undefined, postId: item.postId })), document),
    actionItems: unique(value.actionItems.map((item) => ({ heading: item.action, body: item.reason, postId: item.postId })), document),
    caveats: unique(value.caveats.map((item) => ({ heading: item.title, body: item.explanation, postId: item.postId })), document) }
}
