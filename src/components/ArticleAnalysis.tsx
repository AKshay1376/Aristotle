import { useState } from 'react'
import { matchingSection } from '../article/document'
import { scrollToArticleSection } from '../article/scroll'
import type { ArticleAnalysisState, ArticleDocument } from '../article/types'
import type { ApplyTarget } from '../apply/create'
import { analysisDraft } from '../saved/create'
import type { SavedInsightDraft, SavedSource } from '../saved/types'
import AnalysisSection from './AnalysisSection'
import InsightCard from './InsightCard'
import { prepareArticleDisplay } from './articleDisplay'
import AnalysisLead from './AnalysisLead'
import StateMessage from './StateMessage'
import KnowledgeExplanation from './KnowledgeExplanation'
import { explanationFromGroups } from '../knowledge/adapters'

type Props = {
  state: ArticleAnalysisState
  document?: ArticleDocument
  tabId?: number
  source?: SavedSource
  onSaveInsight: (draft: SavedInsightDraft) => Promise<unknown>
  isSaved: (draft: SavedInsightDraft) => boolean
  onApplyInsight: (target: ApplyTarget) => void
}

export default function ArticleAnalysis({ state, document, tabId, source, onSaveInsight, isSaved, onApplyInsight }: Props) {
  const [scrollError, setScrollError] = useState('')
  if (!document || state.status === 'idle') return null
  const display = state.status === 'ready' ? prepareArticleDisplay(state.analysis) : undefined

  const insight = (item: { heading: string; body?: string; section?: string }) => {
    const body = [item.body, item.section ? `Section: ${item.section}` : undefined].filter(Boolean).join('\n')
    const draft = source ? analysisDraft(source, item.heading, body) : undefined
    const section = matchingSection(document, item.section)
    return <InsightCard key={item.heading} heading={item.heading} body={item.body} section={item.section}
      onOpenSection={section?.anchorId && tabId !== undefined ? () => {
        void scrollToArticleSection(tabId, document.url, section.anchorId!).then((ok) => {
          setScrollError(ok ? '' : 'Could not locate that article section.')
        })
      } : undefined}
      onSave={draft ? () => onSaveInsight(draft) : undefined}
      saved={draft ? isSaved(draft) : false}
      onApply={draft && source ? () => onApplyInsight({ kind: 'insight', title: draft.title,
        content: draft.content, source }) : undefined} />
  }

  return <section aria-label="Article analysis" className="card-surface rounded-2xl px-4 py-3.5">
    <h2 className="mb-2 ui-kicker text-slate-400">Understand</h2>
    {document.partial && <StateMessage tone="partial">Only part of this article is accessible.</StateMessage>}
    {state.status === 'loading' && <StateMessage tone="loading">Understanding article...</StateMessage>}
    {state.status === 'error' && <StateMessage tone="error">{state.message}</StateMessage>}
    {scrollError && <p role="alert" className="text-[11px] text-amber-200">{scrollError}</p>}
    {display && <KnowledgeExplanation data={explanationFromGroups(document.url, document.title, display.tldr,
      { 'Key ideas': display.keyIdeas, Arguments: display.arguments, Frameworks: display.frameworks, Examples: display.examples, 'Action items': display.actionItems,
        Caveats: display.questionsOrCaveats }, { article: document })} source={source} tabId={tabId}
      onSave={onSaveInsight} isSaved={isSaved} onApply={onApplyInsight}><div>
      <AnalysisLead text={display.tldr} />
      {display.coreThesis && <div className="border-t border-white/[0.07] py-2.5">
        <h3 className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-300">Core thesis</h3>
        <p className="mt-1 text-[12px] leading-[1.55] text-slate-300">{display.coreThesis}</p>
      </div>}
      <AnalysisSection title="Key ideas" count={display.keyIdeas.length} initiallyOpen>{display.keyIdeas.map(insight)}</AnalysisSection>
      <AnalysisSection title="Arguments" count={display.arguments.length}>{display.arguments.map(insight)}</AnalysisSection>
      <AnalysisSection title="Frameworks" count={display.frameworks.length}>{display.frameworks.map(insight)}</AnalysisSection>
      <AnalysisSection title="Examples" count={display.examples.length}>{display.examples.map(insight)}</AnalysisSection>
      <AnalysisSection title="Action items" count={display.actionItems.length}>{display.actionItems.map(insight)}</AnalysisSection>
      <AnalysisSection title="Questions & caveats" count={display.questionsOrCaveats.length}>{display.questionsOrCaveats.map(insight)}</AnalysisSection>
    </div></KnowledgeExplanation>}
  </section>
}
