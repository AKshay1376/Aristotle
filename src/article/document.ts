import type { CurrentPage } from '../lib/currentPage'
import type { PageContentState } from '../types/pageContent'
import type { ArticleDocument, ArticleSection } from './types'

const clean = (value: string | undefined, max = 50_000) => (value || '').replace(/\s+/g, ' ').trim().slice(0, max)

export function normalizeArticleUrl(value: string): string {
  const url = new URL(value)
  url.hash = ''
  for (const key of [...url.searchParams.keys()]) if (/^(utm_|fbclid$|gclid$|ref$)/i.test(key)) url.searchParams.delete(key)
  return url.href
}

export function buildArticleDocument(page: CurrentPage, state: PageContentState): ArticleDocument | undefined {
  if (page.status !== 'connected' || page.pageType !== 'article' || state.status !== 'ready' ||
    !state.content || state.content.url !== page.url) return undefined
  const content = state.content
  const rawSections = content.article?.sections ?? []
  const seen = new Set<string>()
  const sections: ArticleSection[] = []
  for (const section of rawSections) {
    const text = section.text.split(/\n+/).map((line) => clean(line)).filter((line) => {
      const key = line.toLocaleLowerCase()
      if (seen.has(key)) return false
      seen.add(key)
      return true
    }).join('\n')
    if (text) sections.push({ text, ...(clean(section.heading, 250) ? { heading: clean(section.heading, 250) } : {}),
      ...(section.anchorId ? { anchorId: section.anchorId } : {}) })
  }
  const body = (sections.length ? sections.map((section) => [section.heading, section.text].filter(Boolean).join('\n')).join('\n\n')
    : content.articleText || content.mainText).slice(0, 150_000).trim()
  const wordCount = body.match(/[\p{L}\p{N}]+/gu)?.length ?? 0
  if (wordCount < 35) return undefined
  let canonicalUrl: string | undefined
  try { canonicalUrl = content.canonicalUrl ? normalizeArticleUrl(content.canonicalUrl) : undefined } catch { /* Invalid canonical. */ }
  return {
    title: clean(content.title || page.title, 300), url: page.url, canonicalUrl,
    author: clean(content.article?.author, 300) || undefined,
    publication: clean(content.article?.publication, 300) || undefined,
    publishedAt: clean(content.article?.publishedAt, 100) || undefined,
    updatedAt: clean(content.article?.updatedAt, 100) || undefined,
    description: clean(content.description, 1_000) || undefined,
    headings: content.headings.slice(0, 60), body, sections,
    wordCount, readingTimeMinutes: Math.max(1, Math.ceil(wordCount / 220)),
    partial: wordCount < 120 || content.article?.accessLimited === true,
  }
}

export function articleIdentity(document: ArticleDocument): string {
  const source = normalizeArticleUrl(document.canonicalUrl || document.url)
  const value = `${document.title}\n${document.body}`
  let hash = 2166136261
  for (let index = 0; index < value.length; index++) {
    hash ^= value.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return `${source}#${(hash >>> 0).toString(16)}`
}

export function matchingSection(document: ArticleDocument, label: string | undefined): ArticleSection | undefined {
  if (!label) return undefined
  const matches = document.sections.filter((section) => section.heading?.toLocaleLowerCase() === label.trim().toLocaleLowerCase())
  return matches.length === 1 ? matches[0] : undefined
}
