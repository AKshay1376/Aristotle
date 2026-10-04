import { validateAnalyzeVideoRequest, validateVideoAnalysis } from '../ai/validation'
import type { AskAnswer, AskRequest } from './types'
import { validateArticleAnalysis } from '../article/validation'
import { validateXAnalysis, validateXDocument } from '../x/validation'
import { validateProductAnalysis, validateProductDocument } from '../shopping/validation'
import { validateProductComparison } from '../shopping/comparison/validation'
import { validateAskProjectContext } from './projectContext'
import { validateSelection } from '../selection/types'
import { selectionAskSource } from '../selection/context'
import { validateAskContextPackage } from '../context/validation'
import { isReasoningMode, validateMultiSourceAnswer } from '../multiSource/validation'

const record = (value: unknown): value is Record<string, unknown> =>
  Boolean(value && typeof value === 'object' && !Array.isArray(value))

const text = (value: unknown, max: number): string | undefined =>
  typeof value === 'string' && value.length <= max ? value.replace(/\s+/g, ' ').trim() : undefined

export function validateAskRequest(input: unknown): AskRequest | undefined {
  if (!record(input) || !record(input.source)) return undefined
  const question = text(input.question, 1_000)
  if (!question) return undefined
  const projectContext = input.projectContext === undefined ? undefined : validateAskProjectContext(input.projectContext)
  if (input.projectContext !== undefined && !projectContext) return undefined
  const contextPackage = input.contextPackage === undefined ? undefined : validateAskContextPackage(input.contextPackage)
  if (input.contextPackage !== undefined && !contextPackage) return undefined
  if(input.reasoningMode!==undefined&&!isReasoningMode(input.reasoningMode))return
  if(input.unavailableSourceIds!==undefined&&(!Array.isArray(input.unavailableSourceIds)||
    input.unavailableSourceIds.length>2||input.unavailableSourceIds.some(id=>id!=='current')))return
  const extras={...(input.reasoningMode?{reasoningMode:input.reasoningMode}:{}),
    ...(input.unavailableSourceIds?.length?{unavailableSourceIds:input.unavailableSourceIds as string[]}:{})}
  let history: AskRequest['history']
  if (input.history !== undefined) {
    if (!Array.isArray(input.history) || input.history.length > 6) return undefined
    history = []
    for (const turn of input.history) {
      if (!record(turn) || (turn.role !== 'user' && turn.role !== 'assistant')) return undefined
      const content = text(turn.content, 1_000)
      if (!content) return undefined
      history.push({ role: turn.role, content })
    }
  }
  const source = input.source
  if (input.selectionContext !== undefined) {
    const selectionContext = validateSelection(input.selectionContext)
    if (!selectionContext || JSON.stringify(source) !== JSON.stringify(selectionAskSource(selectionContext))) return
    return { question, source: selectionAskSource(selectionContext), selectionContext, history, projectContext, contextPackage,...extras }
  }
  if (source.kind === 'context') {
    if (Object.keys(source).length !== 1 || !projectContext &&
      !contextPackage?.selections.length && !contextPackage?.manualSources.length && !contextPackage?.memoryItems.length &&
      !contextPackage?.recentSessions?.length) return
    return { question, source: { kind: 'context' }, history, projectContext, contextPackage,...extras }
  }
  if (source.kind === 'product') {
    const document = validateProductDocument(source.document)
    if (!document) return undefined
    const analysis = source.analysis === undefined ? undefined : validateProductAnalysis(source.analysis)
    if (source.analysis !== undefined && !analysis) return undefined
    const comparison = source.comparison === undefined ? undefined : validateProductComparison(source.comparison, document)
    if (source.comparison !== undefined && !comparison) return undefined
    return { question, source: { kind: 'product', document, ...(analysis ? { analysis } : {}),
      ...(comparison ? { comparison } : {}) }, history, projectContext, contextPackage,...extras }
  }
  if (source.kind === 'x') {
    const document = validateXDocument(source.document)
    if (!document) return undefined
    const analysis = source.analysis === undefined ? undefined : validateXAnalysis(source.analysis, document)
    if (source.analysis !== undefined && !analysis) return undefined
    return { question, source: { kind: 'x', document, ...(analysis ? { analysis } : {}) }, history, projectContext, contextPackage,...extras }
  }
  if (source.kind === 'youtube') {
    const video = validateAnalyzeVideoRequest(source)
    if (!video) return undefined
    const analysis = source.analysis === undefined ? undefined : validateVideoAnalysis(source.analysis)
    if (source.analysis !== undefined && !analysis) return undefined
    return { question, source: { kind: 'youtube', ...video, ...(analysis ? { analysis } : {}) }, history, projectContext, contextPackage,...extras }
  }
  if (source.kind !== 'webpage') return undefined
  const url = text(source.url, 2_000)
  const title = text(source.title, 300)
  const description = source.description === undefined ? undefined : text(source.description, 1_000)
  const mainText = text(source.mainText, 50_000)
  const articleText = source.articleText === undefined ? undefined : text(source.articleText, 150_000)
  if (!url || !title || (!mainText && !articleText) || mainText === undefined || (source.description !== undefined && description === undefined) ||
    (source.articleText !== undefined && articleText === undefined)) return undefined
  try {
    const parsed = new URL(url)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return undefined
  } catch { return undefined }
  if (!Array.isArray(source.headings) || source.headings.length > 100) return undefined
  const headings: { level: 1 | 2 | 3; text: string }[] = []
  for (const heading of source.headings) {
    if (!record(heading) || (heading.level !== 1 && heading.level !== 2 && heading.level !== 3)) return undefined
    const value = text(heading.text, 300)
    if (!value) return undefined
    headings.push({ level: heading.level, text: value })
  }
  let metadata: Record<string, string> | undefined
  if (source.metadata !== undefined) {
    if (!record(source.metadata) || Object.keys(source.metadata).length > 30) return undefined
    metadata = {}
    for (const [key, value] of Object.entries(source.metadata)) {
      const cleanKey = text(key, 100)
      const cleanValue = text(value, 1_000)
      if (!cleanKey || cleanValue === undefined) return undefined
      metadata[cleanKey] = cleanValue
    }
  }
  let sections: Extract<AskRequest['source'], { kind: 'webpage' }>['sections']
  if (source.sections !== undefined) {
    if (!Array.isArray(source.sections) || source.sections.length > 200) return undefined
    sections = []
    let chars = 0
    for (const item of source.sections) {
      if (!record(item)) return undefined
      const content = text(item.text, 150_000)
      const heading = item.heading === undefined ? undefined : text(item.heading, 250)
      const anchorId = item.anchorId === undefined ? undefined : text(item.anchorId, 250)
      if (!content || (item.heading !== undefined && !heading) || (item.anchorId !== undefined && !anchorId)) return undefined
      chars += content.length
      if (chars > 150_000) return undefined
      sections.push({ text: content, ...(heading ? { heading } : {}), ...(anchorId ? { anchorId } : {}) })
    }
  }
  const articleAnalysis = source.articleAnalysis === undefined ? undefined : validateArticleAnalysis(source.articleAnalysis)
  if (source.articleAnalysis !== undefined && !articleAnalysis) return undefined
  return { question, source: { kind: 'webpage', url, title, description, mainText, articleText, headings, metadata,
    isArticle: source.isArticle === true, sections, articleAnalysis }, history, projectContext, contextPackage,...extras }
}

export function validateAskAnswer(value: unknown): AskAnswer | undefined {
  if (!record(value)) return undefined
  const content = text(value.content, 4_000)
  if (!content || !Array.isArray(value.timestamps) || value.timestamps.length > 8) return undefined
  const timestamps: AskAnswer['timestamps'] = []
  for (const item of value.timestamps) {
    if (!record(item) || typeof item.seconds !== 'number' || !Number.isFinite(item.seconds) || item.seconds < 0) return undefined
    const label = text(item.label, 20)
    if (!label) return undefined
    timestamps.push({ seconds: item.seconds, label })
  }
  let sections: AskAnswer['sections']
  if (value.sections !== undefined) {
    if (!Array.isArray(value.sections) || value.sections.length > 4) return undefined
    sections = []
    for (const item of value.sections) {
      if (!record(item)) return undefined
      const heading = text(item.heading, 250)
      const anchorId = item.anchorId === undefined ? undefined : text(item.anchorId, 250)
      if (!heading || (item.anchorId !== undefined && !anchorId)) return undefined
      sections.push({ heading, ...(anchorId ? { anchorId } : {}) })
    }
  }
  let posts: AskAnswer['posts']
  if (value.posts !== undefined) {
    if (!Array.isArray(value.posts) || value.posts.length > 4) return undefined
    posts = []
    for (const item of value.posts) {
      if (!record(item) || typeof item.id !== 'string' || !/^\d{5,25}$/.test(item.id)) return undefined
      const label = text(item.label, 30)
      if (!label) return undefined
      posts.push({ id: item.id, label })
    }
  }
  const multiSource=value.multiSource===undefined?undefined:validateMultiSourceAnswer(value.multiSource)
  if(value.multiSource!==undefined&&!multiSource)return
  return { content, timestamps, ...(sections ? { sections } : {}), ...(posts ? { posts } : {}),
    ...(multiSource?{multiSource}:{}) }
}
