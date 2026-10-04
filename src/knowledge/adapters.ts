import { formatTimestamp } from '../ai/chunking'
import type { TranscriptSegment } from '../types/youtube'
import type { ArticleDocument } from '../article/types'
import type { XThreadDocument } from '../x/types'
import type { ProductComparison } from '../shopping/comparison/types'
import type { AppliedContextResult } from '../apply/types'
import type { ChatMessage } from '../ask/types'
import type { MemoryAnswer } from '../memory/types'
import type { ProductDocument } from '../shopping/types'
import type { KnowledgeVisualization, SourceReference } from './types'
import { validateVisualization } from './validation'

type Item = { heading: string; body?: string; timestamp?: number; section?: string; postId?: string }
export type ExplanationGroups = Record<string, Item[]>
type Grounding = { segments?: TranscriptSegment[]; article?: ArticleDocument; x?: XThreadDocument; product?: ProductDocument; sourceLabel?: string }
const clean = (s: string, max: number) => s.replace(/\s+/g, ' ').trim().slice(0, max)
function boundedIdentity(key: string) {
  if (key.length <= 500) return key
  let a = 2166136261, b = 5381
  for (let i = 0; i < key.length; i++) { a = Math.imul(a ^ key.charCodeAt(i), 16777619); b = Math.imul(b ^ key.charCodeAt(i), 33) }
  return `${key.slice(0, 450)}:${(a >>> 0).toString(16)}:${(b >>> 0).toString(16)}`
}

export function explanationFromGroups(key: string, title: string, summary: string, groups: ExplanationGroups,
  grounding: Grounding = {}): KnowledgeVisualization {
  const references: SourceReference[] = [{ id: 'analysis', kind: grounding.sourceLabel ? 'source' : 'analysis', label: grounding.sourceLabel ? clean(grounding.sourceLabel, 300) : 'Validated Aristotle analysis' }]
  const nodes: KnowledgeVisualization['nodes'] = []
  const seen = new Set<string>()
  for (const [group, items] of Object.entries(groups)) {
    // Keep each group represented before filling the overall bounded view.
    for (const item of items.slice(0, group === 'Visible thread' ? 8 : 3)) {
      const label = clean(item.heading, 300)
      const duplicateKey = label.toLocaleLowerCase()
      if (!label || seen.has(duplicateKey) || nodes.length >= 15) continue
      seen.add(duplicateKey)
      let reference: SourceReference | undefined
      const id = `n${nodes.length}`
      if (item.timestamp !== undefined && Number.isFinite(item.timestamp) && grounding.segments?.length) {
        const closest = grounding.segments.reduce((a, b) => Math.abs(a.start - item.timestamp!) <= Math.abs(b.start - item.timestamp!) ? a : b)
        if (Math.abs(closest.start - item.timestamp) <= 6) reference = { id: `r${id}`, kind: 'timestamp', label: formatTimestamp(closest.start), seconds: closest.start }
      }
      if (item.section && grounding.article) {
        const matches = grounding.article.sections.filter((s) => s.heading?.toLocaleLowerCase() === item.section?.toLocaleLowerCase())
        if (matches.length === 1) reference = { id: `r${id}`, kind: 'heading', label: clean(item.section, 300), ...(matches[0].anchorId ? { anchorId: matches[0].anchorId } : {}) }
      }
      if (item.postId && grounding.x?.posts.some((p) => p.id === item.postId)) {
        reference = { id: `r${id}`, kind: 'post', label: `Post ${grounding.x.posts.findIndex((p) => p.id === item.postId) + 1}`, postId: item.postId }
      }
      if (group === 'Specifications' && grounding.product) {
        const fact = grounding.product.specifications.find((s) => s.name.toLocaleLowerCase() === label.toLocaleLowerCase() && s.value === item.body)
        if (fact) reference = { id: `r${id}`, kind: 'fact', label: clean(`Product fact: ${fact.name}: ${fact.value}`, 300) }
      }
      if (reference) references.push(reference)
      nodes.push({ id, label, ...(item.body?.trim() ? { description: clean(item.body, 2000) } : {}), group, referenceId: reference?.id ?? 'analysis' })
    }
  }
  // Only encode source/analysis membership, never infer causal relations from an unordered list.
  const edges = nodes.map((n) => ({ from: 'source', to: n.id, label: 'Includes' }))
  const numbered = nodes.filter((n) => /^step\s+\d+\b/i.test(n.label)).sort((a, b) => Number(a.label.match(/\d+/)?.[0]) - Number(b.label.match(/\d+/)?.[0]))
  const steps = numbered.length > 1 && numbered.every((n, i) => Number(n.label.match(/\d+/)?.[0]) === i + 1) ? numbered.map((n) => n.id) : []
  if (nodes.length) nodes.unshift({ id: 'source', label: clean(title, 300) || 'Knowledge', group: 'Source', referenceId: 'analysis' })
  const data: KnowledgeVisualization = { key: boundedIdentity(key), title: clean(title, 300) || 'Knowledge', summary: clean(summary, 4000) || clean(title, 300) || 'Knowledge',
    nodes, edges, references, steps, ...(steps.length ? { processLabel: 'Explicit source steps' } : {}), columns: [], rows: [] }
  return validateVisualization(data, references) ?? { ...data, nodes: [], edges: [], steps: [], references: [], rows: [], columns: [] }
}
export function threadExplanation(key: string, title: string, summary: string, groups: ExplanationGroups, document: XThreadDocument) {
  const data = explanationFromGroups(key, title, summary, groups, { x: document })
  if (document.isThread && document.posts.length > 1) {
    // Visible author-post order is evidence; this does not imply a procedural/causal sequence.
    const flow = explanationFromGroups(key, title, summary, { 'Visible thread': document.posts.slice(0, 8).map((p, i) => ({
      heading: `Post ${i + 1}`, body: p.text, postId: p.id,
    })) }, { x: document })
    flow.steps = flow.nodes.map((n) => n.id); flow.processLabel = document.partial ? 'Visible thread order · partial' : 'Visible thread order'
    const flowRefs = flow.references.map((r) => ({ ...r, id: `flow-${r.id}` }))
    const flowNodes = flow.nodes.filter((n) => n.group !== 'Source')
    const root = { id: 'source', label: data.title, group: 'Source', referenceId: 'analysis' }
    const nodes = [root, ...[...flowNodes.map((n) => ({ ...n, referenceId: `flow-${n.referenceId}` })), ...data.nodes.filter((n) => n.group !== 'Source')]
      .slice(0, 15).map((n, i) => ({ ...n, id: `thread${i}` }))]
    return { ...data, nodes,
      references: [...flowRefs, ...data.references].filter((r) => nodes.some((n) => n.referenceId === r.id)),
      edges: nodes.slice(1).map((n) => ({ from: 'source', to: n.id, label: 'Includes' })),
      steps: flowNodes.map((_, i) => `thread${i}`), processLabel: flow.processLabel }
  }
  return data
}
export function comparisonExplanation(value: ProductComparison) {
  const listings = [{ ...value.currentProduct, confidence: 'Current listing' }, ...value.matches.slice(0, 3).map((m) => ({ ...m.candidate, confidence: m.matchConfidence }))]
  const data = explanationFromGroups(`${value.currentProduct.sourceId}:${value.queryIdentity}`, 'Listing comparison', 'Only observed listing attributes. Prices may change; currencies are not converted. Match confidence does not verify missing variants.', {})
  data.references = listings.map((p, i) => ({ id: `listing${i}`, kind: 'source', label: clean(`${p.retailer}: ${p.title}`, 300) }))
  data.columns = listings.map((p) => clean(p.retailer, 300))
  data.rows = (['Title', 'Match confidence', 'Price', 'Currency', 'Brand', 'Model', 'Availability', 'Seller'] as const).map((label) => ({ label,
    values: listings.map((p) => clean((label === 'Title' ? p.title : label === 'Match confidence' ? p.confidence : label === 'Price' ? p.price?.display :
      label === 'Currency' ? p.price?.currency : label === 'Brand' ? p.brand : label === 'Model' ? p.model : label === 'Availability' ? p.availability : p.seller) || 'Unknown', 1000)),
    referenceIds: listings.map((_, i) => `listing${i}`),
  }))
  return data
}
export function appliedExplanation(key: string, projectName: string, result: AppliedContextResult, segments?: TranscriptSegment[]) {
  return explanationFromGroups(key, `Applied to ${projectName}`, result.summary, {
    'Project applications': result.applications.map((a) => ({ heading: a.title, body: a.explanation, timestamp: a.sourceTimestamp })),
    'Experiments': result.experiments.map((e) => ({ heading: e.title, body: [e.action, e.reason, e.successMetric ? `Metric: ${e.successMetric}` : ''].filter(Boolean).join(' ') })),
    'Metrics': result.metrics.map((m) => ({ heading: m })),
    'Next actions': result.nextActions.map((a) => ({ heading: a.action })),
    'Caveats': result.risksOrCaveats.map((c) => ({ heading: c.title, body: c.explanation })),
  }, { segments })
}
export function explicitFrameworkChain(description?: string): string[] {
  if (!description || !/(?:→|->)/.test(description)) return []
  const chain = description.split(/→|->/).map((part) => part.trim())
  // Recognize only a complete, concise chain explicitly written in existing analysis.
  return chain.length >= 2 && chain.length <= 8 && chain.every((part) => part.length > 0 && part.length <= 80 && !/[.!?\n]/.test(part)) ? chain : []
}
export function answerExplanation(key: string, message: Pick<ChatMessage, 'content' | 'timestamps' | 'sections' | 'posts'>) {
  const data = explanationFromGroups(key, 'Answer', message.content, { 'Answer points': message.content.split(/\n+/).filter((p) => p.trim()).slice(0, 8).map((p) => ({ heading: clean(p, 120), body: p })) })
  // These answer references were already grounded by the server against retrieved source excerpts.
  for (const [i, t] of (message.timestamps ?? []).slice(0, 4).entries()) {
    const r: SourceReference = { id: `answer-t${i}`, kind: 'timestamp', label: formatTimestamp(t.seconds), seconds: t.seconds }
    data.references.push(r); data.nodes.push({ id: `answer-t${i}`, label: `Referenced moment ${r.label}`, group: 'References', referenceId: r.id })
  }
  for (const [i, s] of (message.sections ?? []).slice(0, 4).entries()) {
    const r: SourceReference = { id: `answer-h${i}`, kind: 'heading', label: s.heading, ...(s.anchorId ? { anchorId: s.anchorId } : {}) }
    data.references.push(r); data.nodes.push({ id: r.id, label: s.heading, group: 'References', referenceId: r.id })
  }
  for (const [i, p] of (message.posts ?? []).slice(0, 4).entries()) {
    const r: SourceReference = { id: `answer-p${i}`, kind: 'post', label: p.label, postId: p.id }
    data.references.push(r); data.nodes.push({ id: r.id, label: p.label, group: 'References', referenceId: r.id })
  }
  data.edges = data.nodes.filter((n) => n.id !== 'source').map((n) => ({ from: 'source', to: n.id, label: 'Includes' }))
  return data
}
export function memoryExplanation(key: string, answer: MemoryAnswer) {
  const data = answerExplanation(key, { content: answer.content })
  for (const hit of answer.citations.slice(0, 8)) {
    const id = `memory-${hit.id}`
    data.references.push({ id, kind: 'memory', label: clean(hit.sourceTitle || hit.title, 300) })
    data.nodes.push({ id: `citation${data.nodes.length}`, label: clean(hit.title, 300), description: clean(hit.snippet, 2000), group: 'Saved evidence', referenceId: id })
  }
  data.edges = data.nodes.filter((n) => n.id !== 'source').map((n) => ({ from: 'source', to: n.id, label: 'Includes' }))
  return data
}
