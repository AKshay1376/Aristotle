import { historyStats } from '../shopping/tracking/history'
import type { TrackingRecord } from '../shopping/tracking/types'
import type { SavedInsightDraft, SavedSource } from '../saved/types'
import { analysisDraft } from '../saved/create'
import type { ApplyTarget } from '../apply/create'
import PriceHistoryChart from './PriceHistoryChart'

type Props = { record: TrackingRecord; busy: boolean; source?: SavedSource
  onCheck: (id: string) => void; onToggle: (id: string, enabled: boolean) => void; onDelete: (id: string) => void
  onSaveInsight: (draft: SavedInsightDraft) => Promise<unknown>; isSaved: (draft: SavedInsightDraft) => boolean
  onApplyInsight?: (target: ApplyTarget) => void }

export default function TrackedProductCard({ record, busy, source, onCheck, onToggle, onDelete,
  onSaveInsight, isSaved, onApplyInsight }: Props) {
  const { product } = record
  const stats = historyStats(record)
  const savedSource: SavedSource = source ?? { type: 'product', title: product.document.title,
    url: product.document.normalizedUrl, productId: product.sourceProductId }
  const finding = stats?.changePercent !== undefined && stats.count > 1
    ? `${product.document.title}: ${stats.changePercent > 0 ? '+' : ''}${stats.changePercent}% from the tracking baseline. ` +
      `Latest recorded ${stats.current.currency} ${stats.current.amount} at ${stats.current.retailer} on ${new Date(stats.current.capturedAt).toISOString()}.`
    : undefined
  const draft = finding ? analysisDraft(savedSource, `Price finding: ${product.document.title}`, finding) : undefined
  const latest = stats?.current
  const activeAlert = record.alerts.find((alert) => alert.enabled)
  return <section className="card-surface rounded-2xl px-4 py-3" aria-label={`Tracking ${product.document.title}`}>
    <div className="flex items-start justify-between gap-2">
      <div className="min-w-0"><h3 className="truncate text-[12px] font-medium text-slate-100">{product.document.title}</h3>
        <p className="mt-0.5 text-[10px] text-slate-500">{product.mode === 'same_retailer' ? product.document.retailer : 'Lowest verified matching listing'} · {product.trackingEnabled ? 'Tracking' : 'Paused'}</p>
      </div>
      <span className="shrink-0 text-[12px] text-slate-100">{latest ? `${latest.currency} ${latest.amount.toLocaleString()}` : 'No price'}</span>
    </div>
    {activeAlert && <p className="mt-1 text-[10px] text-indigo-200">{activeAlert.rule.type === 'target_price'
      ? `Alert at ${product.currency} ${activeAlert.rule.targetAmount.toLocaleString()}`
      : activeAlert.rule.type === 'percentage_drop'
        ? `Alert after ${activeAlert.rule.percentageDrop}% drop from ${product.currency} ${product.baselineAmount?.toLocaleString()}` : ''}</p>}
    {stats && <>
      {stats.changePercent !== undefined && <p className="mt-1 text-[10px] text-slate-300">
        {stats.changePercent > 0 ? '+' : ''}{stats.changePercent}% since tracking
      </p>}
      <details className="mt-2 border-t border-white/[0.06] pt-2 text-[10px]">
        <summary className="cursor-pointer text-indigo-200">Price history · {stats.count} checks</summary>
      <div className="mt-2 grid grid-cols-3 gap-2 text-[10px]">
        <div><p className="text-slate-500">30-day low</p><p className="mt-0.5 text-slate-200">{stats.low30 === undefined ? '—' : `${product.currency} ${stats.low30.toLocaleString()}`}</p></div>
        <div><p className="text-slate-500">30-day high</p><p className="mt-0.5 text-slate-200">{stats.high30 === undefined ? '—' : `${product.currency} ${stats.high30.toLocaleString()}`}</p></div>
        <div><p className="text-slate-500">Since start</p><p className="mt-0.5 text-slate-200">{stats.changePercent === undefined ? '—' : `${stats.changePercent > 0 ? '+' : ''}${stats.changePercent}%`}</p></div>
      </div>
      <PriceHistoryChart stats={stats} currency={product.currency ?? ''} />
      </details>
    </>}
    <p className="mt-2 text-[10px] text-slate-500">{product.lastCheckedAt ? `Checked ${new Date(product.lastCheckedAt).toLocaleString()}` : 'No provider check yet'}
      {product.lastCheckStatus !== 'ok' && product.lastCheckStatus !== 'never' ? ` · ${product.lastCheckError ?? product.lastCheckStatus}` : ''}</p>
    <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 border-t border-white/[0.06] pt-2 text-[10px]">
      <button type="button" disabled={busy || !product.trackingEnabled} className="text-indigo-200 disabled:opacity-40" onClick={() => onCheck(product.id)}>Check now</button>
      <button type="button" disabled={busy} className="text-indigo-200 disabled:opacity-40" onClick={() => onToggle(product.id, !product.trackingEnabled)}>{product.trackingEnabled ? 'Pause' : 'Resume'}</button>
      {draft && <button type="button" className="text-indigo-200" disabled={isSaved(draft)} onClick={() => void onSaveInsight(draft)}>{isSaved(draft) ? 'Saved' : 'Save finding'}</button>}
      {draft && onApplyInsight && <button type="button" className="text-indigo-200" onClick={() => onApplyInsight({ kind: 'insight', title: draft.title, content: draft.content, source: savedSource })}>Apply to project</button>}
      <button type="button" disabled={busy} className="text-slate-500 hover:text-amber-200 disabled:opacity-40" onClick={() => {
        if (confirm('Delete tracking and all price history for this product? This cannot be undone.')) onDelete(product.id)
      }}>Delete</button>
    </div>
  </section>
}
