import { getXPostId } from './identity'
import type { XAnalysis, XPost, XThreadDocument } from './types'

const record = (value: unknown): value is Record<string, unknown> => Boolean(value && typeof value === 'object' && !Array.isArray(value))
const text = (value: unknown, max: number): string | undefined => typeof value === 'string' && value.length <= max
  ? value.replace(/\s+/g, ' ').trim() : undefined
const optional = (value: unknown, max: number): string | undefined | false =>
  value === undefined || value === null ? undefined : text(value, max) ?? false
const id = (value: unknown): value is string => typeof value === 'string' && /^\d{5,25}$/.test(value)

export function validateXDocument(value: unknown): XThreadDocument | undefined {
  if (!record(value) || !id(value.rootPostId) || !Array.isArray(value.posts) || !value.posts.length || value.posts.length > 30) return undefined
  const canonicalUrl = text(value.canonicalUrl, 2_000)
  if (!canonicalUrl || getXPostId(canonicalUrl) !== value.rootPostId) return undefined
  const posts: XPost[] = []
  const seen = new Set<string>()
  for (const item of value.posts) {
    if (!record(item) || !id(item.id) || seen.has(item.id)) return undefined
    const body = text(item.text, 10_000)
    const authorName = optional(item.authorName, 200), authorHandle = optional(item.authorHandle, 100)
    const createdAt = optional(item.createdAt, 100), url = optional(item.url, 2_000)
    if (!body || authorName === false || authorHandle === false || createdAt === false || url === false ||
      (url && getXPostId(url) !== item.id)) return undefined
    seen.add(item.id)
    let quotedPost: XPost['quotedPost']
    if (item.quotedPost !== undefined) {
      if (!record(item.quotedPost)) return undefined
      const quoteText = text(item.quotedPost.text, 5_000), quoteId = item.quotedPost.id
      const quoteHandle = optional(item.quotedPost.authorHandle, 100), quoteUrl = optional(item.quotedPost.url, 2_000)
      if (!quoteText || (quoteId !== undefined && !id(quoteId)) || quoteHandle === false || quoteUrl === false ||
        (quoteUrl && quoteId && getXPostId(quoteUrl) !== quoteId)) return undefined
      quotedPost = { text: quoteText, ...(quoteId ? { id: quoteId as string } : {}),
        ...(quoteHandle ? { authorHandle: quoteHandle } : {}), ...(quoteUrl ? { url: quoteUrl } : {}) }
    }
    posts.push({ id: item.id, text: body, ...(authorName ? { authorName } : {}),
      ...(authorHandle ? { authorHandle } : {}), ...(createdAt ? { createdAt } : {}),
      ...(url ? { url } : {}), ...(quotedPost ? { quotedPost } : {}) })
  }
  if (posts[0].id !== value.rootPostId) return undefined
  const combinedText = posts.map((post, index) => `[Post ${index + 1} · ${post.id}] ${post.text}` +
    (post.quotedPost ? `\nQuoted post: ${post.quotedPost.text}` : '')).join('\n\n').slice(0, 100_000)
  const authorName = optional(value.authorName, 200), authorHandle = optional(value.authorHandle, 100)
  if (authorName === false || authorHandle === false) return undefined
  return { rootPostId: value.rootPostId, canonicalUrl, posts, combinedText,
    isThread: posts.length > 1, partial: value.partial === true,
    ...(authorName ? { authorName } : {}), ...(authorHandle ? { authorHandle } : {}) }
}

function list<T>(value: unknown, max: number, parse: (item: Record<string, unknown>) => T | undefined): T[] | undefined {
  if (!Array.isArray(value) || value.length > max) return undefined
  const result: T[] = []
  const seen = new Set<string>()
  for (const raw of value) {
    if (!record(raw)) return undefined
    const parsed = parse(raw)
    if (!parsed) continue
    const key = JSON.stringify(parsed).toLocaleLowerCase()
    if (!seen.has(key)) { seen.add(key); result.push(parsed) }
  }
  return result
}

export function validateXAnalysis(value: unknown, document?: XThreadDocument): XAnalysis | undefined {
  if (!record(value)) return undefined
  const tldr = text(value.tldr, 2_000), mainArgument = optional(value.mainArgument, 1_000)
  if (!tldr || mainArgument === false) return undefined
  const postId = (raw: unknown): string | undefined => id(raw) && document?.posts.some((post) => post.id === raw) ? raw : undefined
  const keyIdeas = list(value.keyIdeas, 12, (item) => {
    const title = text(item.title, 180), explanation = text(item.explanation, 1_000)
    return title && explanation ? { title, explanation, postId: postId(item.postId) } : undefined
  })
  const claims = list(value.claims, 12, (item) => {
    const claim = text(item.claim, 800), context = optional(item.context, 800)
    return claim && context !== false ? { claim, context, postId: postId(item.postId) } : undefined
  })
  const frameworks = list(value.frameworks, 8, (item) => {
    const name = text(item.name, 180), explanation = text(item.explanation, 1_000)
    return name && explanation ? { name, explanation, postId: postId(item.postId) } : undefined
  })
  const examples = list(value.examples, 10, (item) => {
    const title = optional(item.title, 180), explanation = text(item.explanation, 1_000)
    return title !== false && explanation ? { title, explanation, postId: postId(item.postId) } : undefined
  })
  const actionItems = list(value.actionItems, 12, (item) => {
    const action = text(item.action, 500), reason = optional(item.reason, 800)
    return action && reason !== false ? { action, reason, postId: postId(item.postId) } : undefined
  })
  const caveats = list(value.caveats, 10, (item) => {
    const title = text(item.title, 180), explanation = text(item.explanation, 1_000)
    return title && explanation ? { title, explanation, postId: postId(item.postId) } : undefined
  })
  if (!keyIdeas || !claims || !frameworks || !examples || !actionItems || !caveats) return undefined
  return { tldr, ...(mainArgument ? { mainArgument } : {}), keyIdeas, claims, frameworks, examples, actionItems, caveats }
}
