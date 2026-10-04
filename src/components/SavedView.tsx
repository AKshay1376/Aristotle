import { useState } from 'react'
import type { AristotleProject } from '../projects/types'
import type { SavedInsight } from '../saved/types'
import SavedInsightCard from './SavedInsightCard'
import { filterSavedInsights } from './savedPresentation'
import StateMessage from './StateMessage'

type Props = {
  insights: SavedInsight[]
  projects: AristotleProject[]
  status: 'loading' | 'ready' | 'error'
  error?: string
  onRemove: (id: string) => Promise<boolean>
  onAssign: (insightId: string, projectId: string, included: boolean) => Promise<boolean>
  onNewProject: (insightId: string) => void
  onAddToContext?: (insightId: string) => void
  currentTabId?: number
  currentVideoId?: string
}

export default function SavedView({ insights, projects, status, error, onRemove, onAssign, onNewProject, onAddToContext,
  currentTabId, currentVideoId }: Props) {
  const [query, setQuery] = useState('')
  const visible = filterSavedInsights(insights, query)
  return <section aria-labelledby="saved-heading" className="mx-auto w-full max-w-lg">
    <div className="mb-3 flex items-center gap-2">
      <h2 id="saved-heading" className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-300">Saved</h2>
      {status === 'ready' && <span className="text-[11px] tabular-nums text-slate-500">· {insights.length}</span>}
    </div>
    {status === 'ready' && insights.length > 0 && <label className="mb-3 block">
      <span className="sr-only">Search saved insights</span>
      <input type="search" value={query} onChange={(event) => setQuery(event.target.value)}
        placeholder="Search saved knowledge" className="w-full rounded-xl border border-white/10 bg-white/[0.035] px-3 py-2 text-[12px] text-slate-100 placeholder:text-slate-500" />
    </label>}
    {status === 'loading' && <StateMessage tone="loading">Loading saved insights...</StateMessage>}
    {status === 'error' && <StateMessage tone="error">{error || 'Saved insights unavailable.'}</StateMessage>}
    {status === 'ready' && !insights.length && <StateMessage tone="empty">Nothing saved yet. Save a page, analysis insight, or Ask answer to find it here.</StateMessage>}
    {status === 'ready' && insights.length > 0 && !visible.length && <StateMessage tone="empty">No saved insights match this search.</StateMessage>}
    {status === 'ready' && visible.length > 0 && <div className="space-y-2">
      {visible.map((insight) => <SavedInsightCard key={insight.id} insight={insight} projects={projects}
        onAssign={onAssign} onNewProject={onNewProject} onRemove={() => onRemove(insight.id)} onAddToContext={onAddToContext}
        currentTabId={currentTabId} currentVideoId={currentVideoId} />)}
    </div>}
    {status !== 'error' && error && <p role="alert" className="mt-3 text-xs text-amber-200">{error}</p>}
  </section>
}
