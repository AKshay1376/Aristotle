import type { ReactNode } from 'react'
import type { ExplanationMode, KnowledgeNode, SourceReference } from '../knowledge/types'
import { explicitFrameworkChain } from '../knowledge/adapters'
import KnowledgeInfographic, { compactKnowledgeText, type KnowledgeVisualProps } from './KnowledgeInfographic'

type ModeProps = KnowledgeVisualProps & { children?: ReactNode; onSaveCollection?: (kind: 'framework' | 'comparison') => void }
const refFor = (props: KnowledgeVisualProps, node: KnowledgeNode) => props.data.references.find((ref) => ref.id === node.referenceId)

function KnowledgeBlock({ node, props, showReference = true }: { node: KnowledgeNode; props: KnowledgeVisualProps; showReference?: boolean }) {
  return <article className="knowledge-visual-block"><h4>{node.label}</h4>
    {node.description && <p>{compactKnowledgeText(node.description)}</p>}
    {showReference && props.reference(refFor(props, node))}{props.actions(node)}
  </article>
}
function KnowledgeNormal({ children }: ModeProps) { return <>{children}</> }
function KnowledgeSimple(props: ModeProps) {
  return <><h3>Quick view</h3><p>{props.data.summary.split(/(?<=[.!?])\s/)[0]}</p>
    <ul>{props.data.nodes.filter((n) => n.group !== 'References' && n.group !== 'Source').slice(0, 3).map((n) =>
      <li key={n.id}>{n.label} {props.reference(refFor(props, n))}</li>)}</ul></>
}
function KnowledgeFramework(props: ModeProps) {
  const framework = props.data.nodes.filter((n) => n.group === 'Frameworks' || n.group === 'Project applications')
  return <><h3>{props.data.title}</h3><p className="knowledge-caption">{framework.some((n) => n.group === 'Project applications')
    ? 'Grounded applications to this Project.' : 'Frameworks described in the analysis.'} Each explanation retains its stated relationships.</p>
    <div className="knowledge-framework">{framework.map((node) => {
      const chain = explicitFrameworkChain(node.description)
      return <article key={node.id} className="knowledge-visual-block"><h4>{node.label}</h4>
        {chain.length ? <ol className="infographic-flow" aria-label={`Stated framework sequence: ${node.label}`}>
          {chain.map((label, i) => <li key={i}><span>{label}</span>{i < chain.length - 1 && <span className="infographic-flow-arrow" aria-hidden="true">↓</span>}</li>)}
        </ol> : node.description && <p>{node.description}</p>}
        {props.reference(refFor(props, node))}{props.actions(node)}</article>
    })}</div>
    {props.onSaveCollection && <button type="button" className="knowledge-ref" onClick={() => props.onSaveCollection?.('framework')}>Save framework</button>}
  </>
}
function KnowledgeConceptMap(props: ModeProps) {
  return <><h3>{props.data.title}</h3><p className="knowledge-caption">Concepts discussed together; lines indicate membership, not cause and effect.</p>
    <div className="knowledge-map"><div className="knowledge-map-root">{props.data.title}</div>
      <svg aria-hidden="true" viewBox="0 0 200 30" preserveAspectRatio="none"><path d="M100 0 V15 H15 M100 15 H185 M15 15 V30 M185 15 V30" fill="none" stroke="currentColor" /></svg>
      <div className="knowledge-map-nodes">{props.data.edges.filter((edge) => edge.from === 'source').slice(0, 8).map((edge) =>
        <KnowledgeBlock key={edge.to} node={props.data.nodes.find((n) => n.id === edge.to)!} props={props} />)}</div>
    </div></>
}
function KnowledgeTimeline(props: ModeProps) {
  const seconds = (n: KnowledgeNode) => (refFor(props, n) as Extract<SourceReference, { kind: 'timestamp' }>).seconds
  const timeline = props.data.nodes.filter((n) => refFor(props, n)?.kind === 'timestamp').sort((a, b) => seconds(a) - seconds(b))
  return <ol className="knowledge-timeline">{timeline.map((n) => <li key={n.id}>
    {props.reference(refFor(props, n))}<KnowledgeBlock node={n} props={props} showReference={false} />
  </li>)}</ol>
}
function KnowledgeComparison(props: ModeProps) {
  const { data } = props
  const style = { gridTemplateColumns: `repeat(${data.columns.length + 1}, minmax(0, 1fr))` }
  return <><p className="knowledge-caption">{data.summary}</p><div className="knowledge-comparison" role="table" aria-label={data.title}>
    <div role="row" className="knowledge-comparison-head" style={style}><span role="columnheader">Attribute</span>{data.columns.map((c, i) => <span role="columnheader" key={i}>{c}</span>)}</div>
    {data.rows.map((row) => <div role="row" className="knowledge-comparison-row" key={row.label} style={style}><strong role="rowheader">{row.label}</strong>
      {row.values.map((v, i) => <div role="cell" key={i}><span className="knowledge-column-name">{data.columns[i]}: </span>{v}</div>)}</div>)}
  </div><div className="knowledge-caption">Sources: {data.references.map((r) => <span key={r.id}>{props.reference(r)} </span>)}</div>
    {props.onSaveCollection && <button type="button" className="knowledge-ref" onClick={() => props.onSaveCollection?.('comparison')}>Save comparison</button>}</>
}
function KnowledgeProcess(props: ModeProps) {
  return <><h3>{props.data.processLabel}</h3><ol className="knowledge-process">{props.data.steps.map((id, i) =>
    <li key={id}><span className="knowledge-step">{i + 1}</span><KnowledgeBlock node={props.data.nodes.find((node) => node.id === id)!} props={props} />
      {i < props.data.steps.length - 1 && <span className="knowledge-arrow" aria-hidden="true">↓</span>}
    </li>)}</ol></>
}
function KnowledgeInteractiveCards(props: ModeProps) {
  return <>{props.data.nodes.filter((n) => n.group !== 'Source').map((node) => <details key={node.id} className="knowledge-card">
    <summary><span className="knowledge-category">{node.group}</span><strong>{node.label}</strong>
      {node.description && <span className="knowledge-takeaway">{compactKnowledgeText(node.description)}</span>}</summary>
    <div className="knowledge-detail">{node.description && <p>{node.description}</p>}
      {props.reference(refFor(props, node))}{props.actions(node)}</div>
  </details>)}</>
}

// One selected component is returned. Normal children are passed only to Normal.
export default function KnowledgeModeView({ mode, children, ...props }: ModeProps & { mode: ExplanationMode }) {
  switch (mode) {
    case 'normal': return <KnowledgeNormal {...props}>{children}</KnowledgeNormal>
    case 'simple': return <KnowledgeSimple {...props} />
    case 'framework': return <KnowledgeFramework {...props} />
    case 'concept_map': return <KnowledgeConceptMap {...props} />
    case 'timeline': return <KnowledgeTimeline {...props} />
    case 'comparison': return <KnowledgeComparison {...props} />
    case 'process': return <KnowledgeProcess {...props} />
    case 'cards': return <KnowledgeInteractiveCards {...props} />
    case 'infographic': return <KnowledgeInfographic {...props} />
  }
}
