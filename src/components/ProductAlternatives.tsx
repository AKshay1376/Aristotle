import { useState } from 'react'
import { analysisDraft } from '../saved/create'
import type { SavedInsightDraft, SavedSource } from '../saved/types'
import type { ApplyTarget } from '../apply/create'
import type { ProductDocument } from '../shopping/types'
import { openRetailerListing } from '../shopping/comparison/open'
import type { RecommendationState, RecommendationIntent, RecommendationRequest, Recommendation } from '../shopping/recommendations/types'
import { candidateProductDocument, recommendationComparison, recommendationComparisonSummary,
  recommendationResultSummary, recommendationSummary } from '../shopping/recommendations/integrations'
import type { TrackingRecord } from '../shopping/tracking/types'

type Props = { open: boolean; onClose: () => void; document?: ProductDocument; state: RecommendationState
  onFind: (input: Omit<RecommendationRequest, 'currentProduct'>) => void; onInvalidate: () => void
  onSelectionChange: (urls: string[]) => void; source?: SavedSource
  onSave: (draft: SavedInsightDraft) => Promise<unknown>; isSaved: (draft: SavedInsightDraft) => boolean
  onApply: (target: ApplyTarget) => void; onTrack: (document: ProductDocument) => Promise<unknown>
  tracked: TrackingRecord[] }
const choices: { id: RecommendationIntent; label: string }[] = [
  { id: 'similar', label: 'Similar' }, { id: 'cheaper', label: 'Cheaper' },
  { id: 'better_value', label: 'Better value' }, { id: 'better_specs', label: 'Better specs' },
  { id: 'custom', label: 'Custom' },
]
const split = (value: string) => value.split(',').map((item) => item.trim()).filter(Boolean)
const money = (price?: { amount: number; currency?: string }) => price?.currency
  ? `${price.currency} ${price.amount.toLocaleString()}` : 'Price unknown'

export default function ProductAlternatives({ open, onClose, document, state, onFind, onInvalidate, onSelectionChange, source,
  onSave, isSaved, onApply, onTrack, tracked }: Props) {
  const [intent, setIntent] = useState<RecommendationIntent>('similar')
  const [budget, setBudget] = useState('')
  const [request, setRequest] = useState('')
  const [features, setFeatures] = useState('')
  const [excludedBrands, setExcludedBrands] = useState('')
  const [storage, setStorage] = useState('')
  const [battery, setBattery] = useState('')
  const [selected, setSelected] = useState<string[]>([])
  const [dirty, setDirty] = useState(false)
  const [trackingUrl, setTrackingUrl] = useState<string>()
  const changed = () => { setDirty(true); onInvalidate(); setSelected([]); onSelectionChange([]) }
  if (!open || !document) return null
  const result = state.status === 'ready' && !dirty ? state.result : undefined
  const chosen = result?.recommendations.filter((item) => selected.includes(item.candidate.url)) ?? []
  const resultDraft = result && source ? analysisDraft(source, `Alternatives for ${document.title}`,
    recommendationResultSummary(result)) : undefined
  const comparisonDraft = chosen.length && source ? analysisDraft(source, `Alternative comparison: ${document.title}`,
    recommendationComparisonSummary(document, chosen)) : undefined
  const saveActions = (draft: SavedInsightDraft) => <div className="flex flex-wrap gap-3 text-[10px]">
    <button type="button" className="text-indigo-200 disabled:opacity-50" disabled={isSaved(draft)}
      onClick={() => void onSave(draft)}>{isSaved(draft) ? 'Saved' : 'Save'}</button>
    <button type="button" className="text-indigo-200" onClick={() => onApply({ kind: 'insight',
      title: draft.title, content: draft.content, source: draft.source })}>Apply to project</button>
  </div>
  const send = () => {
    setSelected([])
    onSelectionChange([])
    setDirty(false)
    onFind({ intent, constraints: {
      ...(budget ? { maxPrice: Number(budget) } : {}),
      ...(features.trim() ? { requiredFeatures: split(features) } : {}),
      ...(excludedBrands.trim() ? { brandExclude: split(excludedBrands) } : {}),
      ...(storage ? { minStorageGb: Number(storage) } : {}),
      ...(battery ? { minBatteryHours: Number(battery) } : {}),
      maxResults: 6,
    }, ...(request.trim() ? { customPrompt: request.trim() } : {}) })
  }
  return <section aria-label="Product alternatives" className="card-surface rounded-2xl px-4 py-3.5">
    <div className="flex items-center justify-between"><h2 className="text-[10px] font-semibold uppercase tracking-[0.16em] text-indigo-200">Find alternatives</h2>
      <button type="button" className="text-[10px] text-slate-400" onClick={onClose}>Close</button></div>
    <p className="mt-1 text-[10px] text-slate-500">Based on this product and the constraints you choose. No shopping profile.</p>
    <div className="mt-2 grid grid-cols-3 gap-1 text-[10px]">{choices.map(({ id, label }) =>
      <label key={id} className={`rounded-lg border px-2 py-1.5 ${intent === id ? 'border-indigo-300/35 text-indigo-100' : 'border-white/[0.06] text-slate-400'}`}>
        <input type="radio" name="recommendation-intent" className="sr-only" checked={intent === id}
          onChange={() => { setIntent(id); changed() }} />{label}</label>)}</div>
    <div className="mt-2 grid grid-cols-2 gap-2 text-[10px]">
      <label className="text-slate-400">Max price ({document.price?.currency ?? 'currency'})
        <input type="number" min="0" value={budget} onChange={(event) => { setBudget(event.target.value); changed() }}
          className="mt-1 w-full rounded-lg border border-white/10 bg-[var(--at-surface)] px-2 py-1.5 text-slate-100" placeholder="Optional" /></label>
      <label className="text-slate-400">Required features
        <input value={features} onChange={(event) => { setFeatures(event.target.value); changed() }}
          className="mt-1 w-full rounded-lg border border-white/10 bg-[var(--at-surface)] px-2 py-1.5 text-slate-100" placeholder="ANC, wireless" /></label>
    </div>
    <label className="mt-2 block text-[10px] text-slate-400">Optional request
      <input value={request} maxLength={300} onChange={(event) => { setRequest(event.target.value); changed() }}
        className="mt-1 w-full rounded-lg border border-white/10 bg-[var(--at-surface)] px-2 py-1.5 text-slate-100"
        placeholder="At least 256GB, better battery life..." /></label>
    <details className="mt-2 text-[10px] text-slate-400"><summary className="cursor-pointer text-indigo-200">More filters</summary>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <label>Exclude brands<input value={excludedBrands} onChange={(event) => { setExcludedBrands(event.target.value); changed() }}
          className="mt-1 w-full rounded-lg border border-white/10 bg-[var(--at-surface)] px-2 py-1.5 text-slate-100" placeholder="Brand A, Brand B" /></label>
        <label>Minimum storage (GB)<input type="number" min="1" value={storage} onChange={(event) => { setStorage(event.target.value); changed() }}
          className="mt-1 w-full rounded-lg border border-white/10 bg-[var(--at-surface)] px-2 py-1.5 text-slate-100" /></label>
        <label>Minimum battery life (h)<input type="number" min="1" value={battery} onChange={(event) => { setBattery(event.target.value); changed() }}
          className="mt-1 w-full rounded-lg border border-white/10 bg-[var(--at-surface)] px-2 py-1.5 text-slate-100" /></label>
      </div></details>
    <button type="button" disabled={state.status === 'loading'} onClick={send}
      className="mt-3 rounded-lg bg-indigo-400/15 px-3 py-1.5 text-[11px] font-medium text-indigo-100 disabled:opacity-50">Find alternatives</button>
    {state.status === 'loading' && <p role="status" className="mt-2 text-[11px] text-slate-400">Searching for alternatives...</p>}
    {state.status === 'error' && <p role="alert" className="mt-2 text-[11px] text-amber-200">{state.message}</p>}
    {result && <div className="mt-3 border-t border-white/[0.07] pt-3">
      <div className="flex items-center justify-between"><h3 className="text-[10px] font-semibold uppercase tracking-[0.14em] text-indigo-200">Alternatives · {result.recommendations.length}</h3>
        <span className="text-[10px] text-slate-500">{result.provider.replaceAll('_', ' ')}</span></div>
      {!result.recommendations.length && <p className="mt-2 text-[11px] text-slate-400">No alternatives matched all your requirements. Try a broader budget or fewer required features.</p>}
      {resultDraft && result.recommendations.length > 0 && <div className="mt-2">{saveActions(resultDraft)}</div>}
      <div className="mt-2 divide-y divide-white/[0.06]">{result.recommendations.map((item: Recommendation) => {
        const candidate = item.candidate
        const candidateDocument = candidateProductDocument(candidate)
        const alreadyTracked = candidateDocument && tracked.some((record) => record.product.sourceProductId === candidateDocument.sourceId)
        const draft = source && analysisDraft(source, `Alternative: ${candidate.title}`, recommendationSummary(item))
        const checked = selected.includes(candidate.url)
        return <article key={candidate.url} className="py-2.5">
          <div className="flex items-start gap-2">
            {candidate.image && <img src={candidate.image} alt="" className="size-11 shrink-0 rounded-lg object-cover" />}
            <div className="min-w-0 flex-1"><h4 className="line-clamp-2 text-[11px] font-medium leading-snug text-slate-100">{candidate.title}</h4>
              <p className="mt-0.5 text-[10px] text-slate-400">{candidate.retailer} · {money(candidate.price)}
                {candidate.rating !== undefined ? ` · ${candidate.rating}/5` : ''}</p></div>
            <label className="shrink-0 text-[10px] text-slate-400" title="Select for comparison">
              <input type="checkbox" aria-label={`Compare ${candidate.title}`} checked={checked}
                disabled={!checked && selected.length >= 3} onChange={() => {
                  const next = checked ? selected.filter((url) => url !== candidate.url) : [...selected, candidate.url]
                  setSelected(next); onSelectionChange(next)
                }} /></label>
          </div>
          <p className="mt-1.5 text-[10px] leading-relaxed text-slate-300"><span className="text-slate-500">Why shown: </span>{item.reasons.join(' · ')}</p>
          {item.tradeoffs.length > 0 && <p className="mt-0.5 text-[10px] leading-relaxed text-slate-400"><span className="text-slate-500">Tradeoffs: </span>{item.tradeoffs.join(' · ')}</p>}
          <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[10px]">
            <button type="button" className="text-indigo-200" onClick={() => void openRetailerListing(candidate.url)}>Open</button>
            {candidateDocument && <button type="button" disabled={Boolean(alreadyTracked || trackingUrl)} className="text-indigo-200 disabled:opacity-50"
              onClick={() => { setTrackingUrl(candidate.url); void onTrack(candidateDocument).finally(() => setTrackingUrl(undefined)) }}>
              {alreadyTracked ? 'Tracking' : trackingUrl === candidate.url ? 'Tracking...' : 'Track price'}</button>}
            {draft && saveActions(draft)}
          </div>
        </article>
      })}</div>
      {chosen.length > 0 && <div className="mt-2 border-t border-white/[0.07] pt-2">
        <h3 className="text-[10px] font-semibold uppercase tracking-[0.14em] text-indigo-200">Compare · {chosen.length} alternatives</h3>
        <div className="mt-2 space-y-2">{chosen.map((item, index) => <div key={item.candidate.url}
          className="rounded-lg border border-white/[0.07] bg-white/[0.025] p-2.5 text-[10px]">
          <p className="mb-1.5 line-clamp-2 font-medium text-slate-200">{item.candidate.title}</p>
          {recommendationComparison(document, chosen).map((row) => <div key={row.label}
            className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-2 border-t border-white/[0.05] py-1.5">
            <span className="min-w-0 break-words text-slate-500">{row.label}</span>
            <span className="min-w-0 break-words text-slate-300">{row.values[index + 1]}
              <span className="block text-slate-500">Current: {row.values[0]}</span></span>
          </div>)}
        </div>)}</div>
        {comparisonDraft && <div className="mt-2">{saveActions(comparisonDraft)}</div>}
      </div>}
      <p className="mt-2 text-[10px] leading-relaxed text-slate-500">Only found listings are ranked. Unknown specifications stay unknown; prices may change.</p>
    </div>}
  </section>
}
