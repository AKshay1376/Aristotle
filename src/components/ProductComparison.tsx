import { analysisDraft } from '../saved/create'
import type { SavedInsightDraft, SavedSource } from '../saved/types'
import type { ApplyTarget } from '../apply/create'
import { comparisonSummary } from '../shopping/comparison/summary'
import { openRetailerListing } from '../shopping/comparison/open'
import type { ComparisonState } from '../shopping/comparison/types'
import StateMessage from './StateMessage'
import KnowledgeExplanation from './KnowledgeExplanation'
import { comparisonExplanation } from '../knowledge/adapters'

type Props = { state: ComparisonState; source?: SavedSource
  onSaveInsight: (draft: SavedInsightDraft) => Promise<unknown>; isSaved: (draft: SavedInsightDraft) => boolean
  onApplyInsight: (target: ApplyTarget) => void }

export default function ProductComparison({ state, source, onSaveInsight, isSaved, onApplyInsight }: Props) {
  if (state.status === 'idle') return null
  const comparison = state.status === 'ready' ? state.comparison : undefined
  const draft = comparison && source ? analysisDraft(source, `Comparison: ${comparison.currentProduct.title}`,
    comparisonSummary(comparison)) : undefined
  return <section aria-label="Product comparison" className="card-surface rounded-2xl px-4 py-3.5">
    <div className="flex items-center justify-between gap-2">
      <h2 className="text-[10px] font-semibold uppercase tracking-[0.16em] text-indigo-200">Comparison</h2>
      {comparison && <span className="text-[10px] text-slate-500">{new Date(comparison.comparedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>}
    </div>
    {state.status === 'loading' && <StateMessage tone="loading">Finding matching listings...</StateMessage>}
    {state.status === 'error' && <StateMessage tone="error">{state.message}</StateMessage>}
    {comparison && <KnowledgeExplanation data={comparisonExplanation(comparison)} source={source}
      onSave={onSaveInsight} isSaved={isSaved} onApply={onApplyInsight} onReference={(ref) => {
        const index = Number(ref.id.replace('listing', ''))
        const url = index === 0 ? comparison.currentProduct.url : comparison.matches[index - 1]?.candidate.url
        if (url) void openRetailerListing(url)
      }}>
      <div className="mt-2 flex items-center justify-between gap-2 border-b border-white/[0.07] pb-2 text-[11px]">
        <span className="truncate text-slate-400">Current · {comparison.currentProduct.retailer}</span>
        <span className="shrink-0 text-slate-100">{comparison.currentProduct.price?.display ?? 'Price unavailable'}</span>
      </div>
      <p className="mt-2 text-[10px] font-medium uppercase tracking-[0.12em] text-slate-500">Found listings · {comparison.matches.length}</p>
      {!comparison.matches.length && <StateMessage tone="empty">No reliable matching listings found.</StateMessage>}
      <div className="mt-1 divide-y divide-white/[0.06]">
        {comparison.matches.map(({ candidate, matchConfidence }) => <div key={candidate.url} className={`py-2 ${matchConfidence === 'possible' ? 'opacity-70' : ''}`}>
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-[11px] font-medium text-slate-100" title={candidate.title}>{candidate.retailer}</p>
              <p className="truncate text-[10px] text-slate-500" title={candidate.title}>{candidate.title}</p>
            </div>
            <span className="shrink-0 text-[11px] text-slate-200">{candidate.price?.display ?? 'Price unavailable'}</span>
          </div>
          <div className="mt-1 flex items-center justify-between gap-2 text-[10px]">
            <span className={matchConfidence === 'possible' ? 'text-amber-200' : 'text-indigo-200'}>
              {matchConfidence === 'exact' ? 'Exact match' : matchConfidence === 'high' ? 'High confidence' : 'Possible match'}
              {candidate.originalPrice ? ` · Was ${candidate.originalPrice.display}` : ''}
            </span>
            <button type="button" className="text-indigo-200 hover:text-indigo-100" onClick={() => void openRetailerListing(candidate.url)}>Open</button>
          </div>
        </div>)}
      </div>
      {comparison.lowestPrice && <div className="mt-2 border-t border-white/[0.07] pt-2">
        <p className="text-[10px] font-medium uppercase tracking-[0.12em] text-slate-500">Lowest among comparable listings found</p>
        <p className="mt-1 text-[13px] font-medium text-slate-100">{comparison.lowestPrice.currency} {comparison.lowestPrice.amount.toLocaleString()} <span className="text-[11px] font-normal text-slate-400">· {comparison.lowestPrice.retailer}</span></p>
        {comparison.currentPriceDifference && <p className="text-[10px] text-slate-400">Potential difference: {comparison.currentPriceDifference.currency} {comparison.currentPriceDifference.amount.toLocaleString()}</p>}
      </div>}
      <p className="mt-2 text-[10px] leading-relaxed text-slate-500">Prices and availability may change. Only found listings are compared; currencies are not converted.</p>
      {draft && <div className="mt-2 flex gap-3 border-t border-white/[0.07] pt-2 text-[10px]">
        <button type="button" className="text-indigo-200 hover:text-indigo-100" disabled={isSaved(draft)} onClick={() => void onSaveInsight(draft)}>{isSaved(draft) ? 'Saved' : 'Save comparison'}</button>
        <button type="button" className="text-indigo-200 hover:text-indigo-100" onClick={() => onApplyInsight({ kind: 'insight', title: draft.title, content: draft.content, source: draft.source })}>Apply to project</button>
      </div>}
    </KnowledgeExplanation>}
  </section>
}
