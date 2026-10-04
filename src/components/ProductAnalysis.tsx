import { analysisDraft } from '../saved/create'
import type { SavedInsightDraft, SavedSource } from '../saved/types'
import type { ApplyTarget } from '../apply/create'
import type { ProductAnalysisState, ProductDocument } from '../shopping/types'
import AnalysisSection from './AnalysisSection'
import InsightCard from './InsightCard'
import AnalysisLead from './AnalysisLead'
import { prepareProductDisplay } from './productDisplay'
import StateMessage from './StateMessage'
import KnowledgeExplanation from './KnowledgeExplanation'
import { explanationFromGroups } from '../knowledge/adapters'

type Props = { state: ProductAnalysisState; document?: ProductDocument; source?: SavedSource
  onSaveInsight: (draft: SavedInsightDraft) => Promise<unknown>; isSaved: (draft: SavedInsightDraft) => boolean
  onApplyInsight: (target: ApplyTarget) => void }

export default function ProductAnalysis({ state, document, source, onSaveInsight, isSaved, onApplyInsight }: Props) {
  if (!document) return null
  const item = (heading: string, body?: string) => {
    const draft = source ? analysisDraft(source, heading, body) : undefined
    return <InsightCard key={`${heading}:${body ?? ''}`} heading={heading} body={body}
      onSave={draft ? () => onSaveInsight(draft) : undefined} saved={draft ? isSaved(draft) : false}
      onApply={draft && source ? () => onApplyInsight({ kind: 'insight', title: draft.title, content: draft.content, source }) : undefined} />
  }
  const analysis = state.status === 'ready' ? prepareProductDisplay(state.analysis) : undefined
  return <section aria-label="Product intelligence" className="card-surface rounded-2xl px-4 py-3.5">
    <h2 className="ui-kicker text-slate-400">Understand</h2>
    {document.availability && <p className="mt-1 text-[10px] text-slate-500">{document.availability}</p>}
    {!analysis && state.status === 'idle' && <p className="mt-2 text-[11px] text-slate-500">Select Understand for product insights.</p>}
    {state.status === 'loading' && <StateMessage tone="loading">Understanding product...</StateMessage>}
    {state.status === 'error' && <StateMessage tone="error">{state.message}</StateMessage>}
    {analysis && <KnowledgeExplanation data={explanationFromGroups(document.sourceId, document.title, analysis.overview,
      { Strengths: analysis.strengths, Tradeoffs: analysis.considerations, 'Best for': analysis.bestFor, 'Not ideal for': analysis.notIdealFor,
        Specifications: analysis.keySpecifications, 'Value notes': analysis.valueNotes }, { product: document })} source={source}
      onSave={onSaveInsight} isSaved={isSaved} onApply={onApplyInsight}><div className="mt-2">
      <AnalysisLead label="Overview" text={analysis.overview} />
      <AnalysisSection title="Strengths" count={analysis.strengths.length} initiallyOpen>{analysis.strengths.map((entry) => item(entry.heading, entry.body))}</AnalysisSection>
      <AnalysisSection title="Considerations" count={analysis.considerations.length}>{analysis.considerations.map((entry) => item(entry.heading, entry.body))}</AnalysisSection>
      <AnalysisSection title="Best for" count={analysis.bestFor.length}>{analysis.bestFor.map((entry) => item(entry.heading))}</AnalysisSection>
      <AnalysisSection title="Not ideal for" count={analysis.notIdealFor.length}>{analysis.notIdealFor.map((entry) => item(entry.heading))}</AnalysisSection>
      <AnalysisSection title="Key specifications" count={analysis.keySpecifications.length}>{analysis.keySpecifications.map((entry) => item(entry.heading, entry.body))}</AnalysisSection>
      <AnalysisSection title="Value notes" count={analysis.valueNotes.length}>{analysis.valueNotes.map((entry) => item(entry.heading, entry.body))}</AnalysisSection>
      <AnalysisSection title="Questions before buying" count={analysis.questionsBeforeBuying.length}>{analysis.questionsBeforeBuying.map((entry) => item(entry.heading))}</AnalysisSection>
    </div></KnowledgeExplanation>}
  </section>
}
