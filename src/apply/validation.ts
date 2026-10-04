import { validateAnalyzeVideoRequest } from '../ai/validation'
import type { AppliedContextResult, ApplyRequest } from './types'
import { validateXDocument } from '../x/validation'
import { getXPostId } from '../x/identity'
import { validateProductDocument } from '../shopping/validation'
import { validateProductComparison } from '../shopping/comparison/validation'

const record = (value: unknown): value is Record<string, unknown> =>
  Boolean(value && typeof value === 'object' && !Array.isArray(value))
const text = (value: unknown, max: number): string | undefined =>
  typeof value === 'string' && value.length <= max ? value.replace(/\s+/g, ' ').trim() : undefined
const optional = (value: unknown, max: number): string | undefined | false =>
  value === undefined || value === null ? undefined : text(value, max) ?? false
const time = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 86_400

export function validateApplyRequest(value: unknown): ApplyRequest | undefined {
  if (!record(value) || !record(value.source) || !record(value.project)) return undefined
  const projectId = text(value.projectId, 100)
  const sourceId = text(value.source.sourceId, 200)
  const title = text(value.source.title, 300)
  const url = text(value.source.url, 2_048)
  const sourceContent = text(value.sourceContent, 150_000)
  const sourceType = value.source.type
  if (!projectId || !sourceId || !title || !url || sourceContent === undefined ||
    !['youtube', 'article', 'webpage', 'x', 'product', 'insight', 'chat'].includes(String(sourceType))) return undefined
  try { if (!['http:', 'https:'].includes(new URL(url).protocol)) return undefined }
  catch { return undefined }
  const videoId = value.source.videoId === undefined ? undefined : text(value.source.videoId, 20)
  const timestamp = value.source.timestamp
  const timestamps = value.source.timestamps
  if (videoId && !/^[\w-]{11}$/.test(videoId)) return undefined
  if (timestamp !== undefined && !time(timestamp)) return undefined
  if (timestamps !== undefined && (!Array.isArray(timestamps) || timestamps.length > 4 || timestamps.some((item) => !time(item)))) return undefined
  if (sourceType === 'youtube' && !videoId) return undefined
  if (['insight', 'chat', 'article', 'webpage', 'x'].includes(String(sourceType)) && !sourceContent) return undefined
  if (sourceType === 'x' && !getXPostId(url)) return undefined
  const source: ApplyRequest['source'] = { sourceId, type: sourceType as ApplyRequest['source']['type'], title, url,
    ...(videoId ? { videoId } : {}), ...(timestamp !== undefined ? { timestamp: timestamp as number } : {}),
    ...(Array.isArray(timestamps) && timestamps.length ? { timestamps: timestamps as number[] } : {}) }
  let segments: ApplyRequest['segments']
  if (sourceType === 'youtube') {
    const parsed = validateAnalyzeVideoRequest({ videoId, title, segments: value.segments })
    if (!parsed) return undefined
    segments = parsed.segments
  } else if (value.segments !== undefined) return undefined
  const xDocument = value.xDocument === undefined ? undefined : validateXDocument(value.xDocument)
  if (value.xDocument !== undefined && (!xDocument || sourceType !== 'x' || xDocument.rootPostId !== getXPostId(url))) return undefined
  if (sourceType === 'x' && !xDocument) return undefined
  const productDocument = value.productDocument === undefined ? undefined : validateProductDocument(value.productDocument)
  if (value.productDocument !== undefined && (!productDocument || sourceType !== 'product' ||
    productDocument.sourceId !== sourceId || productDocument.normalizedUrl !== url)) return undefined
  if (sourceType === 'product' && !productDocument) return undefined
  const productComparison = value.productComparison === undefined ? undefined :
    productDocument ? validateProductComparison(value.productComparison, productDocument) : undefined
  if (value.productComparison !== undefined && !productComparison) return undefined
  let articleSections: ApplyRequest['articleSections']
  if (value.articleSections !== undefined) {
    if (sourceType !== 'article' || !Array.isArray(value.articleSections) || value.articleSections.length > 200) return undefined
    articleSections = []
    let chars = 0
    for (const section of value.articleSections) {
      if (!record(section)) return undefined
      const content = text(section.text, 150_000)
      const heading = section.heading === undefined ? undefined : text(section.heading, 250)
      const anchorId = section.anchorId === undefined ? undefined : text(section.anchorId, 250)
      if (!content || (section.heading !== undefined && !heading) || (section.anchorId !== undefined && !anchorId)) return undefined
      chars += content.length
      if (chars > 150_000) return undefined
      articleSections.push({ text: content, ...(heading ? { heading } : {}), ...(anchorId ? { anchorId } : {}) })
    }
  }

  const projectValue = value.project
  const name = text(projectValue.name, 120)
  const description = optional(projectValue.description, 1_000)
  const type = optional(projectValue.type, 100)
  const context = optional(projectValue.context, 5_000)
  if (!name || description === false || type === false || context === false) return undefined
  let goals: string[] | undefined
  if (projectValue.goals !== undefined) {
    if (!Array.isArray(projectValue.goals) || projectValue.goals.length > 30) return undefined
    goals = []
    for (const goal of projectValue.goals) {
      const clean = text(goal, 300)
      if (!clean) return undefined
      goals.push(clean)
    }
  }
  if (!Array.isArray(value.relevantSavedInsights) || value.relevantSavedInsights.length > 5) return undefined
  const relevantSavedInsights: ApplyRequest['relevantSavedInsights'] = []
  for (const item of value.relevantSavedInsights) {
    if (!record(item)) return undefined
    const id = text(item.id, 100)
    const itemTitle = text(item.title, 300)
    const content = text(item.content, 1_200)
    const sourceTitle = text(item.sourceTitle, 300)
    if (!id || !itemTitle || !content || !sourceTitle) return undefined
    relevantSavedInsights.push({ id, title: itemTitle, content, sourceTitle })
  }
  return { projectId, source, sourceContent, ...(segments ? { segments } : {}),
    ...(articleSections?.length ? { articleSections } : {}),
    ...(xDocument ? { xDocument } : {}),
    ...(productDocument ? { productDocument } : {}),
    ...(productComparison ? { productComparison } : {}),
    project: { name, ...(description ? { description } : {}), ...(type ? { type } : {}),
      ...(goals?.length ? { goals } : {}), ...(context ? { context } : {}) }, relevantSavedInsights }
}

function items<T>(value: unknown, max: number, parse: (item: Record<string, unknown>) => T | undefined): T[] | undefined {
  if (!Array.isArray(value) || value.length > max) return undefined
  const output: T[] = []
  for (const raw of value) {
    if (!record(raw)) return undefined
    const parsed = parse(raw)
    if (!parsed) return undefined
    output.push(parsed)
  }
  return output
}

export function validateAppliedContextResult(value: unknown): AppliedContextResult | undefined {
  if (!record(value)) return undefined
  const summary = text(value.summary, 2_000)
  if (!summary) return undefined
  const applications = items(value.applications, 8, (item) => {
    const title = text(item.title, 180)
    const explanation = text(item.explanation, 1_000)
    const timestamp = item.sourceTimestamp
    return title && explanation && (timestamp === undefined || timestamp === null || time(timestamp))
      ? { title, explanation, ...(time(timestamp) ? { sourceTimestamp: timestamp } : {}) } : undefined
  })
  const experiments = items(value.experiments, 8, (item) => {
    const title = text(item.title, 180)
    const action = text(item.action, 1_000)
    const reason = optional(item.reason, 800)
    const successMetric = optional(item.successMetric, 180)
    return title && action && reason !== false && successMetric !== false
      ? { title, action, ...(reason ? { reason } : {}), ...(successMetric ? { successMetric } : {}) } : undefined
  })
  const risksOrCaveats = items(value.risksOrCaveats, 8, (item) => {
    const title = text(item.title, 180)
    const explanation = text(item.explanation, 1_000)
    return title && explanation ? { title, explanation } : undefined
  })
  const nextActions = items(value.nextActions, 10, (item) => {
    const action = text(item.action, 500)
    const priority = typeof item.priority === 'string' ? text(item.priority, 30)?.toLowerCase() : undefined
    const recognized: 'high' | 'medium' | 'low' | undefined =
      priority === 'high' || priority === 'medium' || priority === 'low' ? priority : undefined
    return action ? { action, ...(recognized ? { priority: recognized } : {}) } : undefined
  })
  if (!Array.isArray(value.metrics) || value.metrics.length > 20) return undefined
  const metrics: string[] = []
  for (const metric of value.metrics) {
    const clean = text(metric, 100)
    if (!clean) return undefined
    metrics.push(clean)
  }
  if (!applications || !experiments || !risksOrCaveats || !nextActions) return undefined
  return { summary, applications, experiments, metrics, risksOrCaveats, nextActions }
}
