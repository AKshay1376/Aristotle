import { formatTimestamp } from '../ai/chunking'
import { useState } from 'react'

type Props = {
  heading: string
  body?: string
  timestamp?: number
  onSeek?: (seconds: number) => void
  section?: string
  onOpenSection?: () => void
  onSave?: () => Promise<unknown>
  saved?: boolean
  onApply?: () => void
}

export default function InsightCard({ heading, body, timestamp, onSeek, section, onOpenSection, onSave, saved, onApply }: Props) {
  const [saving, setSaving] = useState(false)
  return (
    <article className="py-2.5 first:pt-0">
      <div className="flex items-start justify-between gap-3">
        <h4 className="min-w-0 break-words text-[12px] font-medium leading-[1.45] text-slate-100">{heading}</h4>
        {timestamp !== undefined && (
          <button type="button" onClick={() => onSeek?.(timestamp)} aria-label={`Seek video to ${formatTimestamp(timestamp)}`}
            className="reference-pill shrink-0 px-2 py-0.5 font-medium tabular-nums">
            {formatTimestamp(timestamp)}
          </button>
        )}
      </div>
      {body && <p className="mt-1 break-words text-[11px] leading-[1.5] text-slate-400">{body}</p>}
      {section && (onOpenSection ? <button type="button" onClick={onOpenSection}
        className="reference-pill mt-1.5 px-2 py-0.5">{section}</button>
        : <span className="mt-1.5 inline-block text-[10px] text-slate-500">{section}</span>)}
      <div className="flex items-center gap-3">
      {onSave && <button type="button" disabled={saved || saving} onClick={() => {
        setSaving(true)
        void onSave().finally(() => setSaving(false))
      }} className="mt-1.5 text-[10px] font-medium text-slate-500 hover:text-indigo-200 disabled:cursor-default disabled:text-indigo-300/70 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-400">
        {saved ? 'Saved ✓' : saving ? 'Saving...' : 'Save'}
      </button>}
      {onApply && <button type="button" onClick={onApply} className="mt-1.5 text-[10px] font-medium text-indigo-200 hover:text-indigo-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-400">Apply to Project</button>}
      </div>
    </article>
  )
}
