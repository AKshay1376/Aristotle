import { createHash } from 'node:crypto'
import { getXPostId } from '../../src/x/identity'

export type MemorySourceType = 'saved_insight' | 'applied_result' | 'project_context'
export interface MemoryCandidate {
  sourceType: MemorySourceType
  sourceId: string
  projectId: string | null
  projectIds: string[]
  title: string
  content: string
  sourceTitle: string | null
  sourceUrl: string | null
  sourceTimestampSeconds: number | null
  origin: string
  metadata: Record<string, string>
  sourceUpdatedAt: string
  contentHash: string
}

type Project = { id: string; name: string; description?: string | null; type?: string | null;
  goals?: unknown; context?: string | null; updated_at: string; deleted_at?: string | null }
type Source = { id: string; title: string; url: string; type?: string; normalized_url?: string;
  video_id?: string | null; channel?: string | null }
type Insight = { id: string; title: string; content: string; source_id: string; origin: string;
  timestamp_seconds?: number | null; updated_at: string; deleted_at?: string | null }
type Relation = { project_id: string; insight_id: string; deleted_at?: string | null }
type Applied = { id: string; project_id: string; source_id: string; result: unknown;
  updated_at: string; source_type: string }

const clean = (value: unknown, max = 4000): string => typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : ''
const hash = (title: string, content: string): string => createHash('sha256').update(`${title}\n${content}`).digest('hex')
const isRecord = (value: unknown): value is Record<string, unknown> => Boolean(value && typeof value === 'object' && !Array.isArray(value))

function appliedText(raw: unknown): { content: string; timestamp: number | null } {
  if (!isRecord(raw)) return { content: '', timestamp: null }
  const parts: string[] = []
  const summary = clean(raw.summary, 1200)
  if (summary) parts.push(summary)
  let timestamp: number | null = null
  for (const key of ['applications', 'experiments', 'risksOrCaveats', 'nextActions']) {
    if (!Array.isArray(raw[key])) continue
    for (const item of raw[key].slice(0, 12)) {
      if (!isRecord(item)) continue
      const line = [item.title, item.explanation, item.action, item.reason, item.successMetric].map((part) => clean(part, 400)).filter(Boolean).join(': ')
      if (line) parts.push(line)
      if (timestamp === null && typeof item.sourceTimestamp === 'number' && Number.isFinite(item.sourceTimestamp) && item.sourceTimestamp >= 0) timestamp = item.sourceTimestamp
    }
  }
  if (Array.isArray(raw.metrics)) parts.push(...raw.metrics.slice(0, 12).map((part: unknown) => clean(part, 200)).filter(Boolean))
  return { content: clean(parts.join(' ')), timestamp }
}

export function buildMemoryCandidates(input: {
  projects: Project[]; sources: Source[]; insights: Insight[]; relations: Relation[]; applied: Applied[]
}): MemoryCandidate[] {
  const projects = new Map(input.projects.filter((item) => !item.deleted_at).map((item) => [item.id, item]))
  const sources = new Map(input.sources.map((item) => [item.id, item]))
  const relations = new Map<string, string[]>()
  for (const link of input.relations) {
    if (link.deleted_at || !projects.has(link.project_id)) continue
    relations.set(link.insight_id, [...(relations.get(link.insight_id) ?? []), link.project_id])
  }
  const items: MemoryCandidate[] = []
  for (const insight of input.insights) {
    if (insight.deleted_at) continue
    const source = sources.get(insight.source_id)
    const title = clean(insight.title, 500)
    const content = clean(insight.content)
    if (!source || !title || !content) continue
    items.push({ sourceType: 'saved_insight', sourceId: insight.id, projectId: null,
      projectIds: [...new Set(relations.get(insight.id) ?? [])], title, content,
      sourceTitle: clean(source.title, 500), sourceUrl: clean(source.url, 2048),
      sourceTimestampSeconds: typeof insight.timestamp_seconds === 'number' && insight.timestamp_seconds >= 0 ? insight.timestamp_seconds : null,
      origin: insight.origin, metadata: { ...(source.video_id ? { videoId: source.video_id } : {}),
        ...(source.channel ? { channel: source.channel } : {}),
        ...(source.type === 'product' && source.normalized_url ? { productId: source.normalized_url } : {}),
        ...(getXPostId(source.url) ? { xPostId: getXPostId(source.url)! } : {}) },
      sourceUpdatedAt: insight.updated_at, contentHash: hash(title, content) })
  }
  for (const project of projects.values()) {
    const goals = Array.isArray(project.goals) ? project.goals.map((goal) => clean(goal, 300)).filter(Boolean) : []
    const content = clean([project.description, project.context, ...goals].filter(Boolean).join(' '))
    const title = clean(project.name, 500)
    if (!title || !content) continue
    items.push({ sourceType: 'project_context', sourceId: project.id, projectId: project.id,
      projectIds: [project.id], title, content, sourceTitle: null, sourceUrl: null,
      sourceTimestampSeconds: null, origin: 'user_context', metadata: { ...(project.type ? { projectType: project.type } : {}) },
      sourceUpdatedAt: project.updated_at, contentHash: hash(title, content) })
  }
  for (const applied of input.applied) {
    const project = projects.get(applied.project_id)
    const source = sources.get(applied.source_id)
    if (!project || !source) continue
    const { content, timestamp } = appliedText(applied.result)
    const title = clean(`${project.name}: ${source.title}`, 500)
    if (!content || !title) continue
    items.push({ sourceType: 'applied_result', sourceId: applied.id, projectId: project.id,
      projectIds: [project.id], title, content, sourceTitle: clean(source.title, 500),
      sourceUrl: clean(source.url, 2048), sourceTimestampSeconds: timestamp,
      origin: 'apply', metadata: { originalSourceType: clean(applied.source_type, 50),
        ...(source.type === 'product' && source.normalized_url ? { productId: source.normalized_url } : {}),
        ...(getXPostId(source.url) ? { xPostId: getXPostId(source.url)! } : {}) },
      sourceUpdatedAt: applied.updated_at, contentHash: hash(title, content) })
  }
  return items
}
