import { useState } from 'react'
import type { XAnalysisState, XThreadDocument } from '../x/types'
import { scrollToXPost } from '../x/scroll'
import type { SavedInsightDraft, SavedSource } from '../saved/types'
import { analysisDraft } from '../saved/create'
import type { ApplyTarget } from '../apply/create'
import AnalysisSection from './AnalysisSection'
import InsightCard from './InsightCard'
import { prepareXDisplay } from './xDisplay'
import AnalysisLead from './AnalysisLead'
import StateMessage from './StateMessage'
import KnowledgeExplanation from './KnowledgeExplanation'
import { threadExplanation } from '../knowledge/adapters'

type Props = { state: XAnalysisState; document?: XThreadDocument; tabId?: number; source?: SavedSource
  pageUrl: string
  onSaveInsight: (draft: SavedInsightDraft) => Promise<unknown>; isSaved: (draft: SavedInsightDraft) => boolean
  onApplyInsight: (target: ApplyTarget) => void }

export default function XAnalysis({ state, document, tabId, pageUrl, source, onSaveInsight, isSaved, onApplyInsight }: Props) {
  const [scrollError, setScrollError] = useState('')
  if (!document) return null
  const display = state.status === 'ready' ? prepareXDisplay(state.analysis, document) : undefined
  const rootDraft = source ? analysisDraft(source, `Post by @${document.authorHandle || 'author'}`, document.posts[0].text) : undefined
  const insight = (item: { heading: string; body?: string; postId?: string }) => {
    const index = document.posts.findIndex((post) => post.id === item.postId)
    const body = [item.body, index >= 0 ? `Post ${index + 1}` : undefined].filter(Boolean).join('\n')
    const draft = source ? analysisDraft(source, item.heading, body) : undefined
    return <InsightCard key={item.heading} heading={item.heading} body={item.body}
      section={index >= 0 ? `Post ${index + 1}` : undefined}
      onOpenSection={index >= 0 && tabId !== undefined ? () => {
        void scrollToXPost(tabId, pageUrl, item.postId!).then((ok) => {
          setScrollError(ok ? '' : 'Could not locate that visible post.')
        })
      } : undefined}
      onSave={draft ? () => onSaveInsight(draft) : undefined} saved={draft ? isSaved(draft) : false}
      onApply={draft && source ? () => onApplyInsight({ kind: 'insight', title: draft.title,
        content: draft.content, source }) : undefined} />
  }
  return <section aria-label="X analysis" className="card-surface rounded-2xl px-4 py-3.5">
    <div className="mb-2.5">
      <h2 className="ui-kicker text-slate-400">Understand</h2>
      {rootDraft && <button type="button" disabled={isSaved(rootDraft)} onClick={() => void onSaveInsight(rootDraft)}
        className="mt-1.5 text-[10px] text-indigo-200 disabled:text-slate-500">{isSaved(rootDraft) ? 'Root saved ✓' : 'Save root post'}</button>}
    </div>
    {state.status === 'loading' && <StateMessage tone="loading">Understanding X post...</StateMessage>}
    {state.status === 'error' && <StateMessage tone="error">{state.message}</StateMessage>}
    {scrollError && <p role="alert" className="text-[11px] text-amber-200">{scrollError}</p>}
    {display && <KnowledgeExplanation data={threadExplanation(document.rootPostId, source?.title || 'X thread', display.tldr,
      { 'Key ideas': display.keyIdeas, Claims: display.claims, Frameworks: display.frameworks, Examples: display.examples,
        'Action items': display.actionItems, Caveats: display.caveats }, document)} source={source} tabId={tabId}
      onSave={onSaveInsight} isSaved={isSaved} onApply={onApplyInsight}><div>
      <AnalysisLead text={display.tldr} />
      {display.mainArgument && <div className="border-t border-white/[0.07] py-2.5"><h3 className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-300">Main argument</h3>
        <p className="mt-1 text-[12px] leading-[1.55] text-slate-300">{display.mainArgument}</p></div>}
      <AnalysisSection title="Key ideas" count={display.keyIdeas.length} initiallyOpen>{display.keyIdeas.map(insight)}</AnalysisSection>
      <AnalysisSection title="Claims" count={display.claims.length}>{display.claims.map(insight)}</AnalysisSection>
      <AnalysisSection title="Frameworks" count={display.frameworks.length}>{display.frameworks.map(insight)}</AnalysisSection>
      <AnalysisSection title="Examples" count={display.examples.length}>{display.examples.map(insight)}</AnalysisSection>
      <AnalysisSection title="Action items" count={display.actionItems.length}>{display.actionItems.map(insight)}</AnalysisSection>
      <AnalysisSection title="Caveats" count={display.caveats.length}>{display.caveats.map(insight)}</AnalysisSection>
    </div></KnowledgeExplanation>}
  </section>
}
