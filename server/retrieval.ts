import { formatTimestamp } from '../src/ai/chunking'
import type { AskRequest } from '../src/ask/types'
import type { TranscriptSegment } from '../src/types/youtube'
import { productAnalysisInput } from './productAnalysis'
import { comparisonContext } from '../src/shopping/comparison/summary'
import type { VideoSectionAnalysis } from './videoSections'

const STOP_WORDS = new Set([
  'about', 'after', 'are', 'can', 'could', 'did', 'does', 'explain', 'for', 'from', 'give', 'have',
  'how', 'into', 'main', 'near', 'page', 'part', 'please', 'said', 'say', 'should', 'simple', 'simply',
  'the', 'their', 'there', 'these', 'this', 'three', 'video', 'was', 'what', 'when', 'where', 'which',
  'who', 'why', 'with', 'would', 'you', 'your', 'ideas', 'important', 'point', 'remember', 'summarize',
])

type Chunk = { text: string; start?: number; end?: number; segments?: TranscriptSegment[]; heading?: string; anchorId?: string }

function termsOf(question: string): string[] {
  return [...new Set(question.toLocaleLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? [])]
    .filter((term) => !STOP_WORDS.has(term))
}

function timestampQuestion(question: string): number | undefined {
  const match = question.match(/\b(\d{1,2}):([0-5]\d)(?::([0-5]\d))?\b/)
  if (!match) return undefined
  return match[3] ? Number(match[1]) * 3_600 + Number(match[2]) * 60 + Number(match[3])
    : Number(match[1]) * 60 + Number(match[2])
}

export function isBroadVideoQuestion(question: string): boolean {
  return /\b(summariz(?:e|ation)|overview|overall|entire|whole|main ideas|key ideas|major lessons|big picture|what happens|what is this video about)\b/i.test(question) &&
    !/\b(at \d|about (?:pricing|price|cost|a specific)|when does|where does)\b/i.test(question)
}

function transcriptChunks(segments: TranscriptSegment[]): Chunk[] {
  const chunks: Chunk[] = []
  let group: TranscriptSegment[] = []
  let length = 0
  const flush = () => {
    if (!group.length) return
    chunks.push({
      text: group.map((segment) => `[${formatTimestamp(segment.start)}] ${segment.text}`).join('\n'),
      start: group[0].start,
      end: group.at(-1)!.start + (group.at(-1)!.duration ?? 0),
      segments: group,
    })
    group = []
    length = 0
  }
  for (const segment of segments) {
    const lineLength = segment.text.length + 16
    if (group.length && length + lineLength > 2_400) flush()
    group.push(segment)
    length += lineLength
  }
  flush()
  return chunks
}

function pageChunks(value: string): Chunk[] {
  const text = value.replace(/\s+/g, ' ').trim()
  const chunks: Chunk[] = []
  let offset = 0
  while (offset < text.length) {
    let end = Math.min(text.length, offset + 2_400)
    if (end < text.length) {
      const space = text.lastIndexOf(' ', end)
      if (space > offset + 1_500) end = space
    }
    chunks.push({ text: text.slice(offset, end).trim() })
    offset = end
  }
  return chunks
}

function articleChunks(sections: { heading?: string; text: string; anchorId?: string }[]): Chunk[] {
  const chunks: Chunk[] = []
  for (const section of sections) {
    for (const part of pageChunks(section.text)) chunks.push({ ...part, heading: section.heading,
      anchorId: section.anchorId, text: `${section.heading ? `[Section: ${section.heading}]\n` : ''}${part.text}` })
  }
  return chunks
}

function score(chunk: Chunk, terms: string[]): number {
  const haystack = chunk.text.toLocaleLowerCase()
  return terms.reduce((total, term) => total + (haystack.includes(term) ? 1 + Math.min(3, haystack.split(term).length - 2) : 0), 0)
}

function chooseChunks(chunks: Chunk[], question: string, maxMatches = 3): Chunk[] {
  if (chunks.length <= 1) return chunks
  const time = timestampQuestion(question)
  if (time !== undefined && chunks[0].start !== undefined) {
    let index = chunks.findIndex((chunk) => time >= (chunk.start ?? 0) && time <= (chunk.end ?? 0))
    if (index < 0) index = chunks.reduce((best, chunk, candidate) =>
      Math.abs((chunk.start ?? 0) - time) < Math.abs((chunks[best].start ?? 0) - time) ? candidate : best, 0)
    return chunks.slice(Math.max(0, index - 1), Math.min(chunks.length, index + 3))
  }
  if (/\b(near|at|toward) the end\b|\blast part\b/i.test(question)) return chunks.slice(-3)
  const terms = termsOf(question)
  const ranked = chunks.map((chunk, index) => ({ chunk, index, score: score(chunk, terms) }))
    .sort((a, b) => b.score - a.score || a.index - b.index)
  if (!terms.length || ranked[0].score === 0) {
    return [...new Set([0, Math.floor(chunks.length / 3), Math.floor(chunks.length * 2 / 3), chunks.length - 1])]
      .map((index) => chunks[index])
  }
  return ranked.filter((item) => item.score > 0).slice(0, maxMatches)
    .sort((a, b) => a.index - b.index).map(({ chunk }) => chunk)
}

export function retrieveContext(request: AskRequest, cachedVideoSections?: VideoSectionAnalysis[]): { source: Record<string, unknown>; excerpts: string[];
  segments: TranscriptSegment[]; sections: { heading: string; anchorId?: string }[];
  posts: { id: string; label: string }[] } {
  const { source: input, question } = request
  if (input.kind === 'context') return { source: { kind: 'context' }, excerpts: [],
    segments: [], sections: [], posts: [] }
  if (input.kind === 'product') {
    return { source: { kind: 'product', title: input.document.title, retailer: input.document.retailer },
      excerpts: [JSON.stringify(productAnalysisInput(input.document)),
        ...(input.comparison ? [JSON.stringify({ comparison: comparisonContext(input.comparison) })] : [])],
      segments: [], sections: [], posts: [] }
  }
  if (input.kind === 'x') {
    const ordinal = /\b(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|\d+)(?:st|nd|rd|th)?\s+post\b/i.exec(question)?.[1]?.toLowerCase()
    const named = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth']
    const position = ordinal ? (named.indexOf(ordinal) >= 0 ? named.indexOf(ordinal) + 1 : Number(ordinal)) : undefined
    const chunks = input.document.posts.map((post, index) => ({
      text: `[Post ${index + 1} · ${post.id}] ${post.text}` +
        (post.quotedPost ? `\nQuoted post: ${post.quotedPost.text}` : ''),
      heading: post.id,
    }))
    const selected = position && position > 0 && position <= chunks.length ? [chunks[position - 1]]
      : chooseChunks(chunks, question, 4)
    return { source: { kind: 'x', rootPostId: input.document.rootPostId,
      authorHandle: input.document.authorHandle, partial: input.document.partial,
      ...(input.analysis ? { existingAnalysis: { tldr: input.analysis.tldr,
        mainArgument: input.analysis.mainArgument, keyIdeas: input.analysis.keyIdeas.slice(0, 8) } } : {}) },
      excerpts: selected.map((chunk) => chunk.text), segments: [], sections: [],
      posts: selected.map((chunk) => ({ id: chunk.heading!, label: `Post ${input.document.posts.findIndex((post) => post.id === chunk.heading) + 1}` })) }
  }
  if (input.kind === 'youtube') {
    if (cachedVideoSections?.length && isBroadVideoQuestion(question)) {
      const referencedTimes = new Set(cachedVideoSections.flatMap((section) => [
        ...section.notableMoments.map((moment) => moment.timestampSeconds),
        ...section.keyIdeas.flatMap((idea) => idea.timestampSeconds === undefined ? [] : [idea.timestampSeconds]),
      ]))
      return { source: { kind: 'youtube', videoId: input.videoId, title: input.title, channel: input.channel,
        description: input.description, contextKind: 'validated_section_summaries',
        sectionCount: cachedVideoSections.length },
      excerpts: cachedVideoSections.map((section) => JSON.stringify({
        range: `${formatTimestamp(section.startSeconds)}–${formatTimestamp(section.endSeconds)}`,
        summary: section.summary.slice(0, 550), keyIdeas: section.keyIdeas.slice(0, 2),
        notableMoments: section.notableMoments.slice(0, 2),
      })),
      segments: input.segments.filter((segment) => referencedTimes.has(segment.start)), sections: [], posts: [] }
    }
    const selected = chooseChunks(transcriptChunks(input.segments), question)
    return {
      source: {
        kind: 'youtube', videoId: input.videoId, title: input.title, channel: input.channel,
        description: input.description,
        ...(input.analysis ? {
          existingAnalysis: { tldr: input.analysis.tldr, keyIdeas: input.analysis.keyIdeas.slice(0, 8) },
        } : {}),
      },
      excerpts: selected.map((chunk) => chunk.text),
      segments: selected.flatMap((chunk) => chunk.segments ?? []),
      sections: [],
      posts: [],
    }
  }
  // An explicit app skill has already bounded and normalized a visible view in
  // the content script. Keep that view together so inbox rows and PR changes
  // are not silently dropped by topical webpage chunk ranking.
  const appHost = (() => { try { return new URL(input.url).hostname } catch { return '' } })()
  const appLimit = input.metadata?.['aristotle:scope'] === 'visible content from explicit action' &&
    input.metadata?.['aristotle:app'] === 'gmail' && appHost === 'mail.google.com' ? 20_000 :
    input.metadata?.['aristotle:scope'] === 'visible content from explicit action' &&
      input.metadata?.['aristotle:app'] === 'github' && appHost === 'github.com' ? 30_000 : 0
  if (appLimit) return { source: { kind: 'webpage', url: input.url, title: input.title,
    metadata: input.metadata, scope: 'explicit_visible_app_view' },
    excerpts: [input.mainText.slice(0, appLimit)], segments: [], sections: [], posts: [] }
  const selected = chooseChunks(input.isArticle && input.sections?.length
    ? articleChunks(input.sections) : pageChunks(input.articleText?.trim() || input.mainText), question,
    input.isArticle ? 2 : 3)
  const seen = new Set<string>()
  const sections = selected.filter((chunk) => {
    if (!chunk.heading || seen.has(chunk.heading)) return false
    seen.add(chunk.heading)
    return true
  }).map((chunk) => ({ heading: chunk.heading!, ...(chunk.anchorId ? { anchorId: chunk.anchorId } : {}) }))
  return {
    source: {
      kind: 'webpage', url: input.url, title: input.title, description: input.description,
      headings: input.headings.slice(0, 30), metadata: input.metadata,
      ...(input.articleAnalysis ? { existingArticleAnalysis: {
        tldr: input.articleAnalysis.tldr, coreThesis: input.articleAnalysis.coreThesis,
        keyIdeas: input.articleAnalysis.keyIdeas.slice(0, 8),
      } } : {}),
    },
    excerpts: selected.map((chunk) => chunk.text),
    segments: [],
    sections,
    posts: [],
  }
}
