import { getXPostId } from './identity'
import type { XPost, XPostCandidate, XThreadDocument } from './types'

const compact = (value: string) => value.replace(/\s+/g, ' ').trim()

export function assembleXThread(url: string, candidates: XPostCandidate[]): XThreadDocument | undefined {
  const rootId = getXPostId(url)
  if (!rootId) return undefined
  const rootIndex = candidates.findIndex((item) => item.id === rootId && compact(item.text))
  if (rootIndex < 0) return undefined
  const root = candidates[rootIndex]
  const posts: XPost[] = []
  const seen = new Set<string>()
  const append = (item: XPostCandidate) => {
    if (seen.has(item.id)) return
    seen.add(item.id)
    posts.push({ id: item.id, text: compact(item.text), authorName: item.authorName,
      authorHandle: item.authorHandle, createdAt: item.createdAt, url: item.url, replyToId: item.replyToId,
      quotedPost: item.quotedPost })
  }
  append(root)
  let previousId = root.id
  for (const candidate of candidates.slice(rootIndex + 1)) {
    if (posts.length >= 30) break
    const sameAuthor = Boolean(root.authorHandle && candidate.authorHandle &&
      root.authorHandle.toLocaleLowerCase() === candidate.authorHandle.toLocaleLowerCase())
    const priorNumber = /^(\d{1,2})\s*\/\s*(\d{1,2})\b/.exec(posts.at(-1)?.text || '')
    const nextNumber = /^(\d{1,2})\s*\/\s*(\d{1,2})\b/.exec(candidate.text)
    const numberedChain = Boolean(priorNumber && nextNumber && Number(nextNumber[1]) === Number(priorNumber[1]) + 1 &&
      nextNumber[2] === priorNumber[2])
    const chained = candidate.replyToId === previousId || numberedChain || Boolean(candidate.continuationHint &&
      candidate.replyToHandle && root.authorHandle &&
      candidate.replyToHandle.toLocaleLowerCase() === root.authorHandle.toLocaleLowerCase())
    if (!sameAuthor || !chained || !compact(candidate.text)) break
    append(candidate)
    previousId = candidate.id
  }
  const numbering = /^\s*(\d{1,2})\s*\/\s*(\d{1,2})\b/.exec(root.text)
  const expected = numbering ? Number(numbering[2]) : undefined
  const partial = Boolean(expected && (expected > posts.length || Number(numbering?.[1]) > 1)) ||
    Boolean(root.continuationHint && posts.length === 1)
  const canonicalUrl = root.url || url
  return { rootPostId: rootId, authorName: root.authorName, authorHandle: root.authorHandle,
    posts, canonicalUrl, combinedText: posts.map((post, index) => `[Post ${index + 1} · ${post.id}] ${post.text}` +
      (post.quotedPost ? `\nQuoted post: ${post.quotedPost.text}` : '')).join('\n\n').slice(0, 100_000),
    isThread: posts.length > 1, partial }
}
