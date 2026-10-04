import { useId, type ReactNode } from 'react'
import { explicitFrameworkChain } from '../knowledge/adapters'
import type { KnowledgeNode, KnowledgeVisualization, SourceReference } from '../knowledge/types'

export type KnowledgeVisualProps = {
  data: KnowledgeVisualization
  reference: (reference?: SourceReference) => ReactNode
  actions: (node: KnowledgeNode) => ReactNode
}

export function compactKnowledgeText(value: string, max = 180): string {
  const text = value.replace(/\s+/g, ' ').trim()
  const sentence = text.split(/(?<=[.!?])\s/)[0]
  if (sentence.length <= max) return sentence
  const clipped = sentence.slice(0, max - 1).replace(/\s+\S*$/, '').trimEnd()
  return `${clipped || sentence.slice(0, max - 1)}…`
}

const sectionLabel = (group: string) => ({
  'key ideas': 'Key ideas', frameworks: 'Framework / Flow', highlights: 'Highlights',
  'action items': 'Action items', 'project applications': 'Project applications', 'next actions': 'Next actions',
} as Record<string, string>)[group]

// This composition deliberately contains no details/summary or Normal analysis children.
export default function KnowledgeInfographic({ data, reference, actions }: KnowledgeVisualProps) {
  const headingId = useId()
  const groups = new Map<string, { label: string; nodes: KnowledgeNode[] }>()
  for (const node of data.nodes) {
    const key = node.group.trim().toLocaleLowerCase()
    if (key === 'source' || !node.label.trim()) continue
    const group = groups.get(key) ?? { label: sectionLabel(key) || node.group, nodes: [] }
    group.nodes.push(node)
    groups.set(key, group)
  }
  const preferred = ['key ideas', 'frameworks', 'project applications', 'highlights', 'action items', 'next actions']
  const order = [...preferred.filter((key) => groups.has(key)), ...[...groups.keys()].filter((key) => !preferred.includes(key))]
  const refFor = (node: KnowledgeNode) => data.references.find((ref) => ref.id === node.referenceId && ref.kind !== 'analysis')
  const summary = data.summary.trim().split(/(?<=[.!?])\s/).slice(0, 2).join(' ')

  return <div className="knowledge-infographic">
    <header className="infographic-lead"><h3>{data.title}</h3></header>
    {summary && <section className="infographic-summary" aria-labelledby={`${headingId}-summary`}>
      <h4 id={`${headingId}-summary`}>TL;DR</h4>
      <p title={data.summary}>{summary}</p>
    </section>}
    {order.map((key, sectionIndex) => {
      const group = groups.get(key)!
      const isFramework = key === 'frameworks'
      const isMoment = key === 'highlights' || key === 'references'
      const isAction = key === 'action items' || key === 'next actions'
      return <section key={key} className={`infographic-section${isAction ? ' infographic-action-section' : ''}`}
        aria-labelledby={`${headingId}-${sectionIndex}`} data-infographic-section={key}>
        <h4 id={`${headingId}-${sectionIndex}`}>{group.label}<span className="infographic-count"> · {group.nodes.length}</span></h4>
        <div className="infographic-blocks">{group.nodes.map((node, index) => {
          const chain = isFramework ? explicitFrameworkChain(node.description) : []
          return <article key={node.id} className={`infographic-block${isMoment ? ' infographic-moment' : ''}${isAction ? ' infographic-action' : ''}`}>
            {key === 'key ideas' && <span className="infographic-number" aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>}
            <div className="infographic-block-content">
              {isMoment && <div className="infographic-reference">{reference(refFor(node))}</div>}
              <h5>{node.label}</h5>
              {chain.length > 0 ? <ol aria-label={`Stated flow: ${node.label}`} className="infographic-flow">
                {chain.map((label, i) => <li key={i}><span>{label}</span>{i < chain.length - 1 && <span className="infographic-flow-arrow" aria-hidden="true">↓</span>}</li>)}
              </ol> : node.description && node.description.trim() !== node.label.trim() && <p title={node.description}>{compactKnowledgeText(node.description)}</p>}
              {!isMoment && <div className="infographic-reference">{reference(refFor(node))}</div>}
              {actions(node)}
            </div>
          </article>
        })}</div>
      </section>
    })}
    {data.references.some((ref) => ref.kind === 'analysis') && <p className="knowledge-caption">Validated Aristotle analysis</p>}
  </div>
}
