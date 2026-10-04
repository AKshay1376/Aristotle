import type { ExplanationMode, KnowledgeVisualization, SourceReference } from './types'

const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const text = (v: unknown, max: number): v is string => typeof v === 'string' && !!v.trim() && v.length <= max
// References must come from the adapter's source registry, not arbitrary visual/AI output.
export function validateVisualization(value: unknown, allowedReferences: SourceReference[]): KnowledgeVisualization | undefined {
  if (!object(value) || !text(value.key, 500) || !text(value.title, 300) || !text(value.summary, 4000)) return
  if (!Array.isArray(value.nodes) || value.nodes.length > 16 || !Array.isArray(value.edges) || value.edges.length > 20 ||
    !Array.isArray(value.references) || value.references.length > 24 || !Array.isArray(value.steps) || value.steps.length > 12 ||
    !Array.isArray(value.columns) || value.columns.length > 4 || !Array.isArray(value.rows) || value.rows.length > 12) return
  const refs = new Map(allowedReferences.map((ref) => [ref.id, ref]))
  const referenceIds = new Set<string>()
  for (const ref of value.references) {
    if (!object(ref) || !text(ref.id, 200) || !text(ref.label, 300) || referenceIds.has(ref.id)) return
    if (!['timestamp', 'heading', 'post', 'source', 'fact', 'memory', 'analysis'].includes(String(ref.kind))) return
    if (ref.kind === 'post' && (typeof ref.postId !== 'string' || !/^\d{5,25}$/.test(ref.postId))) return
    if (ref.kind === 'heading' && ref.anchorId !== undefined && !text(ref.anchorId, 250)) return
    if (JSON.stringify(ref) !== JSON.stringify(refs.get(ref.id))) return
    if (ref.kind === 'timestamp' && (typeof ref.seconds !== 'number' || !Number.isFinite(ref.seconds) || ref.seconds < 0)) return
    referenceIds.add(ref.id)
  }
  const ids = new Set<string>()
  for (const node of value.nodes) {
    if (!object(node) || !text(node.id, 100) || ids.has(node.id) || !text(node.label, 300) || !text(node.group, 100) ||
      (node.description !== undefined && !text(node.description, 2000)) || typeof node.referenceId !== 'string' || !referenceIds.has(node.referenceId)) return
    ids.add(node.id)
  }
  for (const edge of value.edges) {
    if (!object(edge) || typeof edge.from !== 'string' || typeof edge.to !== 'string' || edge.from === edge.to ||
      !ids.has(edge.from) || !ids.has(edge.to) || !text(edge.label, 100)) return
  }
  if (value.steps.some((id) => typeof id !== 'string' || !ids.has(id)) || new Set(value.steps).size !== value.steps.length ||
    (value.processLabel !== undefined && !text(value.processLabel, 100))) return
  if (value.columns.some((column) => !text(column, 300))) return
  for (const row of value.rows) {
    if (!object(row) || !text(row.label, 100) || !Array.isArray(row.values) || row.values.length !== value.columns.length ||
      row.values.some((v) => !text(v, 1000)) || !Array.isArray(row.referenceIds) || row.referenceIds.length !== value.columns.length ||
      row.referenceIds.some((id) => typeof id !== 'string' || !referenceIds.has(id))) return
  }
  if (JSON.stringify(value).length > 40_000) return
  return value as unknown as KnowledgeVisualization
}
export function availableModes(data: KnowledgeVisualization): ExplanationMode[] {
  return ['normal', 'simple', ...(data.nodes.some((n) => n.group === 'Frameworks' || n.group === 'Project applications') ? ['framework' as const] : []),
    ...(data.edges.length ? ['concept_map' as const] : []),
    ...(data.nodes.some((n) => data.references.find((r) => r.id === n.referenceId)?.kind === 'timestamp') ? ['timeline' as const] : []),
    ...(data.columns.length > 1 && data.rows.length ? ['comparison' as const] : []),
    ...(data.steps.length > 1 ? ['process' as const] : []), ...(data.nodes.length ? ['cards' as const, 'infographic' as const] : [])]
}
export function modeForSource(selection: { key: string; mode: ExplanationMode }, data: KnowledgeVisualization): ExplanationMode {
  return selection.key === data.key && availableModes(data).includes(selection.mode) ? selection.mode : 'normal'
}
