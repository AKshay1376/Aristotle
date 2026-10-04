import type { SavedInsightDraft } from '../saved/types'
import type { TrackingRecord } from '../shopping/tracking/types'
import TrackedProductCard from './TrackedProductCard'
import StateMessage from './StateMessage'

type Props = { items: TrackingRecord[]; status: 'loading' | 'ready' | 'offline'; error: string; busyId?: string
  onRefresh: () => void; onCheck: (id: string) => void; onToggle: (id: string, enabled: boolean) => void
  onDelete: (id: string) => void; onSaveInsight: (draft: SavedInsightDraft) => Promise<unknown>
  isSaved: (draft: SavedInsightDraft) => boolean }
export default function TrackingView({ items, status, error, busyId, onRefresh, onCheck, onToggle, onDelete,
  onSaveInsight, isSaved }: Props) {
  return <div className="mx-auto flex w-full max-w-lg flex-col gap-3">
    <div className="flex items-center justify-between"><h2 className="text-[12px] font-semibold uppercase tracking-[0.14em] text-slate-300">Tracking · {items.length}</h2>
      <button type="button" className="text-[11px] text-indigo-200" onClick={onRefresh}>Refresh</button></div>
    {status === 'offline' && <StateMessage tone="offline">{`${error || 'Tracking server is offline.'} Showing cached history.`}</StateMessage>}
    {status === 'loading' && !items.length && <StateMessage tone="loading">Loading tracked products...</StateMessage>}
    {!items.length && status !== 'loading' && <StateMessage tone="empty">No products tracked yet. Open a product page and choose Track.</StateMessage>}
    {items.map((record) => <TrackedProductCard key={record.product.id} record={record} busy={busyId === record.product.id}
      onCheck={onCheck} onToggle={onToggle} onDelete={onDelete} onSaveInsight={onSaveInsight} isSaved={isSaved} />)}
  </div>
}
