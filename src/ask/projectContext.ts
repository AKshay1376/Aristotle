import type { AristotleProject } from '../projects/types'
import type { MemoryHit } from '../memory/types'
import type { ApplyRequest } from '../apply/types'

export interface AskProjectContext {
  project: Pick<AristotleProject, 'id' | 'name' | 'description' | 'type' | 'goals' | 'context'>
  savedKnowledge: ApplyRequest['relevantSavedInsights']
  memory: { id: string; title: string; content: string; sourceTitle?: string }[]
  memoryStatus: 'included' | 'no_matches' | 'unavailable'
}
export function projectMemory(hits: MemoryHit[], projectId: string): AskProjectContext['memory'] {
  return hits.filter((hit) => hit.projectId === projectId).slice(0, 4).map((hit) => ({
    id: hit.id, title: hit.title.slice(0, 300), content: hit.snippet.slice(0, 1200), sourceTitle: hit.sourceTitle?.slice(0, 300),
  }))
}
export function validateAskProjectContext(value: unknown): AskProjectContext | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return
  const raw = value as Record<string, unknown>
  if (!raw.project || typeof raw.project !== 'object' || Array.isArray(raw.project)) return
  const p = raw.project as Record<string, unknown>
  const text = (v: unknown, max: number) => typeof v === 'string' && v.trim().length > 0 && v.length <= max
  if (!text(p.id, 100) || !text(p.name, 120)) return
  for (const [field, max] of [['description', 1000], ['type', 100], ['context', 5000]] as const) {
    if (p[field] !== undefined && !text(p[field], max)) return
  }
  if (p.goals !== undefined && (!Array.isArray(p.goals) || p.goals.length > 30 || p.goals.some((g) => !text(g, 300)))) return
  if (!['included', 'no_matches', 'unavailable'].includes(String(raw.memoryStatus))) return
  for (const field of ['savedKnowledge', 'memory'] as const) {
    if (!Array.isArray(raw[field]) || raw[field].length > 4) return
    for (const item of raw[field]) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) return
      const s = item as Record<string, unknown>
      if (!text(s.id, 200) || !text(s.title, 300) || !text(s.content, 1200) ||
        (s.sourceTitle !== undefined && !text(s.sourceTitle, 300)) || (field === 'savedKnowledge' && !text(s.sourceTitle, 300))) return
    }
  }
  // Reconstruct the allowlisted shape; no arbitrary fields or executable markup.
  const snippets = (items: unknown) => (items as Record<string, unknown>[]).map((s) => ({
    id: s.id as string, title: s.title as string, content: s.content as string,
    ...(s.sourceTitle ? { sourceTitle: s.sourceTitle as string } : {}),
  }))
  return { project: { id: p.id as string, name: p.name as string,
    ...(p.description ? { description: p.description as string } : {}), ...(p.type ? { type: p.type as string } : {}),
    ...(p.context ? { context: p.context as string } : {}), ...(p.goals ? { goals: p.goals as string[] } : {}) },
    savedKnowledge: snippets(raw.savedKnowledge).map((s) => ({ ...s, sourceTitle: s.sourceTitle! })), memory: snippets(raw.memory), memoryStatus: raw.memoryStatus as AskProjectContext['memoryStatus'] }
}
