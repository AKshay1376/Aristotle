import type { ArticleAnalysis, ArticleDocument } from './types'

const record = (value: unknown): value is Record<string, unknown> => Boolean(value && typeof value === 'object' && !Array.isArray(value))
const text = (value: unknown, max: number) => typeof value === 'string' && value.length <= max
  ? value.replace(/\s+/g, ' ').trim() : undefined
const optional = (value: unknown, max: number): string | undefined | false =>
  value === null || value === undefined ? undefined : text(value, max) ?? false

export function validateArticleDocument(value: unknown): ArticleDocument | undefined {
  if (!record(value)) return undefined
  const title = text(value.title, 300), url = text(value.url, 2_000), body = text(value.body, 200_000)
  if (!title || !url || !body || body.length < 100 || !Array.isArray(value.headings) || value.headings.length > 100 ||
    !Array.isArray(value.sections) || value.sections.length > 200) return undefined
  try { if (!['http:', 'https:'].includes(new URL(url).protocol)) return undefined } catch { return undefined }
  const fields = ['canonicalUrl', 'author', 'publication', 'publishedAt', 'updatedAt', 'description'] as const
  const metadata: Record<string, string> = {}
  for (const field of fields) {
    const found = optional(value[field], field === 'canonicalUrl' ? 2_000 : 1_000)
    if (found === false) return undefined
    if (found) metadata[field] = found
  }
  if (metadata.canonicalUrl) {
    try { if (!['http:', 'https:'].includes(new URL(metadata.canonicalUrl).protocol)) return undefined } catch { return undefined }
  }
  const headings: ArticleDocument['headings'] = []
  for (const heading of value.headings) {
    if (!record(heading) || ![1, 2, 3].includes(Number(heading.level))) return undefined
    const label = text(heading.text, 250)
    if (!label) return undefined
    headings.push({ level: heading.level as 1 | 2 | 3, text: label })
  }
  const sections: ArticleDocument['sections'] = []
  let sectionChars = 0
  for (const section of value.sections) {
    if (!record(section)) return undefined
    const content = text(section.text, 100_000), heading = optional(section.heading, 250), anchorId = optional(section.anchorId, 250)
    if (!content || heading === false || anchorId === false) return undefined
    sectionChars += content.length
    if (sectionChars > 200_000) return undefined
    sections.push({ text: content, ...(heading ? { heading } : {}), ...(anchorId ? { anchorId } : {}) })
  }
  const wordCount = body.match(/[\p{L}\p{N}]+/gu)?.length ?? 0
  return { title, url, ...metadata, headings, body, sections, wordCount,
    readingTimeMinutes: Math.max(1, Math.ceil(wordCount / 220)), partial: Boolean(value.partial) }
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

export function validateArticleAnalysis(value: unknown, document?: ArticleDocument): ArticleAnalysis | undefined {
  if (!record(value)) return undefined
  const tldr = text(value.tldr, 2_000), coreThesis = optional(value.coreThesis, 1_000)
  if (!tldr || coreThesis === false) return undefined
  const section = (raw: unknown): string | undefined => {
    const name = optional(raw, 250)
    if (!name || !document) return undefined
    const matches = document.sections.filter((item) => item.heading?.toLocaleLowerCase() === name.toLocaleLowerCase())
    return matches.length === 1 ? matches[0].heading : undefined
  }
  const keyIdeas = list(value.keyIdeas, 12, (item) => {
    const title = text(item.title, 180), explanation = text(item.explanation, 1_000)
    return title && explanation ? { title, explanation, section: section(item.section) } : undefined
  })
  const argumentsList = list(value.arguments, 12, (item) => {
    const claim = text(item.claim, 500), reasoning = optional(item.reasoning, 1_000), evidence = optional(item.evidence, 1_000)
    return claim && reasoning !== false && evidence !== false ? { claim, reasoning, evidence, section: section(item.section) } : undefined
  })
  const frameworks = list(value.frameworks, 8, (item) => {
    const name = text(item.name, 180), explanation = text(item.explanation, 1_000)
    return name && explanation ? { name, explanation, section: section(item.section) } : undefined
  })
  const examples = list(value.examples, 10, (item) => {
    const title = optional(item.title, 180), explanation = text(item.explanation, 1_000)
    return title !== false && explanation ? { title, explanation, section: section(item.section) } : undefined
  })
  const actionItems = list(value.actionItems, 12, (item) => {
    const action = text(item.action, 500), reason = optional(item.reason, 800)
    return action && reason !== false ? { action, reason, section: section(item.section) } : undefined
  })
  const questionsOrCaveats = list(value.questionsOrCaveats, 10, (item) => {
    const title = text(item.title, 180), explanation = text(item.explanation, 1_000)
    return title && explanation ? { title, explanation, section: section(item.section) } : undefined
  })
  if (!keyIdeas || !argumentsList || !frameworks || !examples || !actionItems || !questionsOrCaveats) return undefined
  return { tldr, ...(coreThesis ? { coreThesis } : {}), keyIdeas, arguments: argumentsList, frameworks,
    examples, actionItems, questionsOrCaveats }
}
