import { useId, useState } from 'react'
import type { ProductDocument } from '../shopping/types'
import type { ComparisonState } from '../shopping/comparison/types'
import type { StartTrackingInput, TrackingRecord } from '../shopping/tracking/types'
import type { SavedInsightDraft, SavedSource } from '../saved/types'
import type { ApplyTarget } from '../apply/create'
import TrackedProductCard from './TrackedProductCard'
import FieldHelp from './FieldHelp'

type Props = { document?: ProductDocument; comparison: ComparisonState; records: TrackingRecord[]; busyId?: string
  onStart: (input: StartTrackingInput) => Promise<unknown>; onCheck: (id: string) => void
  onToggle: (id: string, enabled: boolean) => void; onDelete: (id: string) => void
  source?: SavedSource; onSaveInsight: (draft: SavedInsightDraft) => Promise<unknown>
  isSaved: (draft: SavedInsightDraft) => boolean; onApplyInsight: (target: ApplyTarget) => void }

export default function ProductTracking({ document, comparison, records, busyId, onStart, onCheck, onToggle,
  onDelete, source, onSaveInsight, isSaved, onApplyInsight }: Props) {
  const amountId = useId()
  const [open, setOpen] = useState(false)
  const [mode, setMode] = useState<StartTrackingInput['mode']>('same_retailer')
  const [ruleType, setRuleType] = useState<StartTrackingInput['rule']['type']>('history_only')
  const [amount, setAmount] = useState('')
  if (!document) return null
  const lowestAvailable = comparison.status === 'ready' && comparison.comparison.matches.some((item) =>
    item.matchConfidence !== 'possible' && item.candidate.price?.currency === document.price?.currency)
  const allowLowest = lowestAvailable || records.some((record) => record.product.mode === 'lowest_match')
  const validNumber = Number(amount)
  const rule = ruleType === 'target_price' ? { type: 'target_price' as const, targetAmount: validNumber }
    : ruleType === 'percentage_drop' ? { type: 'percentage_drop' as const, percentageDrop: validNumber }
      : { type: 'history_only' as const }
  const valid = Boolean(document.price?.currency && Number.isFinite(document.price.amount) &&
    (ruleType === 'history_only' || (validNumber > 0 && (ruleType !== 'percentage_drop' || validNumber < 100))))
  return <div className="flex flex-col gap-2">
    <section className="card-surface rounded-2xl px-4 py-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[10px] font-semibold uppercase tracking-[0.16em] text-indigo-200">Price tracking</h2>
        <button type="button" className="text-[10px] text-indigo-200" onClick={() => setOpen(!open)}>{open ? 'Cancel' : 'Track price'}</button>
      </div>
      {!document.price?.currency && <p className="mt-2 text-[11px] text-slate-400">A current price and currency are needed to start tracking.</p>}
      {!records.length && !open && <p className="mt-2 text-[11px] text-slate-500">Tracking is off until you choose to start it.</p>}
      {open && <div className="mt-2 space-y-2 border-t border-white/[0.06] pt-2 text-[11px]">
        <p className="text-slate-300">Current price: {document.price?.display ?? 'Unavailable'}</p>
        <label className="block text-slate-400">Track offers
          <select value={mode} onChange={(event) => setMode(event.target.value as StartTrackingInput['mode'])}
            className="mt-1 w-full rounded-lg border border-white/10 bg-[var(--at-surface)] px-2 py-1.5 text-slate-200">
            <option value="same_retailer">Current retailer only</option>
            <option value="lowest_match" disabled={!allowLowest}>Lowest verified matching listing</option>
          </select>
        </label>
        {!allowLowest && <p className="text-[10px] text-slate-500">Run Compare first to enable matching retailer tracking.</p>}
        <fieldset className="space-y-1 text-slate-300"><legend className="mb-1 text-slate-400">Alert me when</legend>
          {([['history_only', 'Just track history'], ['target_price', 'Price reaches a target'],
            ['percentage_drop', 'Price drops from starting price']] as const).map(([value, label]) =>
            <label key={value} className="flex items-center gap-2"><input type="radio" name="tracking-rule" checked={ruleType === value}
              onChange={() => setRuleType(value)} />{label}</label>)}
        </fieldset>
        {ruleType !== 'history_only' && <label htmlFor={amountId} className="block text-slate-400">{ruleType === 'target_price' ? `Target (${document.price?.currency ?? ''})` : 'Drop (%)'}
          <FieldHelp text={ruleType === 'target_price' ? 'Aristotle alerts you when a verified price reaches this amount.' : 'Percentage decrease from the verified starting price.'} />
          <input id={amountId} type="number" min="0.01" max={ruleType === 'percentage_drop' ? '99.99' : undefined} step="0.01" value={amount}
            onChange={(event) => setAmount(event.target.value)} className="mt-1 w-full rounded-lg border border-white/10 bg-[var(--at-surface)] px-2 py-1.5 text-slate-200" />
        </label>}
        <button type="button" disabled={!valid || busyId === 'new' || (mode === 'lowest_match' && !allowLowest)}
          className="rounded-lg bg-indigo-400/15 px-3 py-1.5 text-[11px] font-medium text-indigo-100 disabled:opacity-40"
          onClick={() => { void onStart({ document, mode, rule }).then((item) => { if (item) setOpen(false) }) }}>
          {records.some((record) => record.product.mode === mode) ? 'Update alert' : 'Start tracking'}</button>
      </div>}
    </section>
    {records.map((record) => <TrackedProductCard key={record.product.id} record={record} busy={busyId === record.product.id}
      source={source} onCheck={onCheck} onToggle={onToggle} onDelete={onDelete}
      onSaveInsight={onSaveInsight} isSaved={isSaved} onApplyInsight={onApplyInsight} />)}
  </div>
}
