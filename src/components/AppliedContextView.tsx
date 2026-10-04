import { useState } from 'react'
import { formatTimestamp } from '../ai/chunking'
import type { AppliedContextResult } from '../apply/types'
import { seekToTimestamp } from '../youtube/seekToTimestamp'
import KnowledgeExplanation from './KnowledgeExplanation'
import { appliedExplanation } from '../knowledge/adapters'
import type { TranscriptSegment } from '../types/youtube'
import type { SavedSource, SavedInsightDraft } from '../saved/types'
import type { ApplyTarget } from '../apply/create'

type Props = { projectName: string; result: AppliedContextResult; tabId?: number; videoId?: string; segments?: TranscriptSegment[]; visual?: boolean
  source?: SavedSource; onSave?: (draft: SavedInsightDraft) => Promise<unknown>; isSaved?: (draft: SavedInsightDraft) => boolean; onApply?: (target: ApplyTarget) => void }

const heading = (label: string, count?: number) => <h3 className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400">
  {label}{count !== undefined && <span className="text-slate-600"> · {count}</span>}
</h3>

export default function AppliedContextView({ projectName, result, tabId, videoId, segments, source, onSave, isSaved, onApply, visual }: Props) {
  const [seekError, setSeekError] = useState('')
  const seek = async (seconds: number) => {
    if (tabId === undefined || !videoId || !await seekToTimestamp(tabId, videoId, seconds)) {
      setSeekError('Could not seek the current video.')
    } else setSeekError('')
  }
  return <section aria-label="Applied to Project" className="card-surface rounded-2xl px-4 py-3.5">
    <div className="border-b border-white/[0.07] pb-3">
      <p className="text-[10px] font-semibold uppercase tracking-[0.15em] text-indigo-200">Applied to</p>
      <h2 className="mt-1 break-words text-[14px] font-semibold text-slate-100">{projectName}</h2>
    </div>
    <KnowledgeExplanation data={appliedExplanation(`${source?.url || 'apply'}:${projectName}`, projectName, result, segments)}
      source={source} tabId={tabId} videoId={videoId} onSave={onSave} isSaved={isSaved} onApply={onApply} initialMode={visual ? 'infographic' : 'normal'}>
    <div className="space-y-4 pt-3">
      <div>{heading('Overview')}<p className="mt-1.5 break-words text-[12px] leading-[1.55] text-slate-200">{result.summary}</p></div>
      {result.applications.length > 0 && <div>{heading('Applications', result.applications.length)}
        <div className="mt-1 space-y-2.5">{result.applications.map((item, index) => <article key={`${item.title}-${index}`} className="border-t border-white/[0.05] pt-2 first:border-0 first:pt-0">
          <div className="flex items-start justify-between gap-2"><h4 className="text-[12px] font-medium text-slate-100">{item.title}</h4>
            {item.sourceTimestamp !== undefined && <button type="button" onClick={() => void seek(item.sourceTimestamp!)}
              aria-label={`Seek video to ${formatTimestamp(item.sourceTimestamp)}`}
              className="shrink-0 rounded-full bg-indigo-300/[0.09] px-2 py-0.5 text-[10px] tabular-nums text-indigo-200 hover:bg-indigo-300/[0.17]">{formatTimestamp(item.sourceTimestamp)}</button>}
          </div><p className="mt-1 text-[11px] leading-[1.5] text-slate-400">{item.explanation}</p>
        </article>)}</div>
      </div>}
      {result.experiments.length > 0 && <div>{heading('Experiments', result.experiments.length)}
        <div className="mt-1 space-y-2.5">{result.experiments.map((item, index) => <article key={`${item.title}-${index}`} className="border-t border-white/[0.05] pt-2 first:border-0 first:pt-0">
          <h4 className="text-[12px] font-medium text-slate-100">{item.title}</h4>
          <p className="mt-1 text-[11px] leading-[1.5] text-slate-400">{item.action}</p>
          {item.reason && <p className="mt-1 text-[11px] leading-[1.5] text-slate-500">{item.reason}</p>}
          {item.successMetric && <p className="mt-1 text-[10px] text-indigo-200">Metric: {item.successMetric}</p>}
        </article>)}</div>
      </div>}
      {result.metrics.length > 0 && <div>{heading('Metrics')}<div className="mt-2 flex flex-wrap gap-1.5">
        {result.metrics.map((metric) => <span key={metric} className="rounded-full bg-white/[0.055] px-2 py-1 text-[10px] text-slate-300">{metric}</span>)}
      </div></div>}
      {result.risksOrCaveats.length > 0 && <div>{heading('Watch out for')}<div className="mt-2 space-y-2">
        {result.risksOrCaveats.map((item, index) => <div key={`${item.title}-${index}`}><p className="text-[11px] font-medium text-slate-200">{item.title}</p>
          <p className="mt-0.5 text-[11px] leading-[1.5] text-slate-400">{item.explanation}</p></div>)}
      </div></div>}
      {result.nextActions.length > 0 && <div>{heading('Next actions')}<ul className="mt-2 space-y-1.5">
        {result.nextActions.map((item, index) => <li key={`${item.action}-${index}`} className="flex gap-2 text-[11px] leading-[1.5] text-slate-300"><span className="text-indigo-300">□</span><span>{item.action}</span></li>)}
      </ul></div>}
    </div>
    </KnowledgeExplanation>
    {seekError && <p role="alert" className="mt-3 text-[11px] text-amber-200">{seekError}</p>}
  </section>
}
