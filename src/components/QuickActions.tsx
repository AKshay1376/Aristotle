import Icon from './Icon'

type QuickActionsProps = {
  onSummarize: () => void
  onSave: () => void
  onAsk: () => void
  onApply: () => void
  onCompare?: () => void
  onAlternatives?: () => void
  onTrack?: () => void
  shoppingTool?: 'understand' | 'compare' | 'alternatives' | 'track'
}

export default function QuickActions({ onSummarize, onSave, onAsk, onApply, onCompare, onAlternatives, onTrack,
  shoppingTool }: QuickActionsProps) {
  return (
    <section aria-label="Current source actions" className="space-y-2">
      <div className="grid grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1fr)] gap-2">
        <button type="button" onClick={onSummarize} className="primary-action flex min-w-0 items-center justify-center gap-1.5 rounded-xl px-2 py-2 text-[11px] font-semibold">
          <Icon name="spark" className="size-4 shrink-0" />Understand</button>
        <button type="button" onClick={onSave} className="action-button flex min-w-0 items-center justify-center gap-1 rounded-xl px-2 py-2 text-[11px] font-medium text-slate-200">
          <Icon name="bookmark" className="size-3.5 shrink-0" />Save</button>
        <button type="button" onClick={onApply} className="action-button flex min-w-0 items-center justify-center gap-1 rounded-xl px-2 py-2 text-[11px] font-medium text-slate-200">Apply</button>
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-0.5 text-[11px]">
        <button type="button" onClick={onAsk} aria-label="Focus Ask Aristotle input"
          className="context-action inline-flex items-center gap-1"><Icon name="message" className="size-3.5" />Ask</button>
        {(onCompare || onAlternatives || onTrack) && <span className="ui-kicker text-slate-500">Shopping</span>}
        {onCompare && <button type="button" aria-current={shoppingTool === 'compare' ? 'true' : undefined} onClick={onCompare} className="context-action">Compare</button>}
        {onAlternatives && <button type="button" aria-current={shoppingTool === 'alternatives' ? 'true' : undefined} onClick={onAlternatives} className="context-action">Alternatives</button>}
        {onTrack && <button type="button" aria-current={shoppingTool === 'track' ? 'true' : undefined} onClick={onTrack} className="context-action">Track</button>}
      </div>
    </section>
  )
}
