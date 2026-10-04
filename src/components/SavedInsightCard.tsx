import { useState } from 'react'
import type { AristotleProject } from '../projects/types'
import { openSavedInsight } from '../saved/open'
import type { SavedInsight } from '../saved/types'
import { useActiveProject } from '../projects/ActiveProjectContext'
import KnowledgeExplanation from './KnowledgeExplanation'
import { explanationFromGroups } from '../knowledge/adapters'

type Props = {
  insight: SavedInsight
  projects: AristotleProject[]
  onAssign: (insightId: string, projectId: string, included: boolean) => Promise<boolean>
  onNewProject: (insightId: string) => void
  onRemove?: () => Promise<boolean>
  onRemoveFromProject?: () => Promise<boolean>
  onAddToContext?: (insightId: string) => void
  currentTabId?: number
  currentVideoId?: string
}

const sourceLabel = (insight: SavedInsight) => {
  if (insight.source.channel) return insight.source.channel
  try { return new URL(insight.source.url).hostname.replace(/^www\./, '') }
  catch { return insight.source.type }
}

export default function SavedInsightCard({ insight, projects, onAssign, onNewProject, onRemove, onRemoveFromProject, onAddToContext,
  currentTabId, currentVideoId }: Props) {
  const [chooserOpen, setChooserOpen] = useState(false)
  const [busyId, setBusyId] = useState<string>()
  const [error, setError] = useState('')
  const active = useActiveProject()

  const open = async (jump: boolean) => {
    const ok = await openSavedInsight(insight, jump, currentTabId, currentVideoId)
    setError(ok ? '' : 'Could not open this saved source.')
  }

  const assign = async (projectId: string, included: boolean) => {
    setBusyId(projectId)
    const ok = await onAssign(insight.id, projectId, included)
    setBusyId(undefined)
    setError(ok ? '' : 'Could not update this project assignment.')
  }

  const remove = async (action: () => Promise<boolean>) => {
    const ok = await action()
    if (!ok) setError('Could not remove this item. Try again.')
  }

  const linked = projects.filter((project) => insight.projectIds?.includes(project.id)).map((project) => project.name)
  return <article className="card-surface rounded-xl px-3 py-2.5">
    <div className="flex items-start justify-between gap-2">
      <h3 className="min-w-0 break-words text-[12px] font-medium leading-[1.45] text-slate-100">{insight.title}</h3>
      {insight.timestamp && <span className="shrink-0 rounded-full bg-indigo-300/[0.09] px-2 py-0.5 text-[10px] tabular-nums text-indigo-200">{insight.timestamp.label}</span>}
    </div>
    <KnowledgeExplanation data={explanationFromGroups(insight.id, insight.title, insight.content.slice(0, 4000),
      { 'Saved knowledge': [{ heading: insight.title, body: insight.content }] }, { sourceLabel: insight.source.title })} source={insight.source}
      onReference={() => void open(Boolean(insight.timestamp))}>
      <p className="mt-1 line-clamp-2 break-words text-[11px] leading-[1.5] text-slate-400">{insight.content}</p>
    </KnowledgeExplanation>
    <p className="mt-1.5 truncate text-[10px] text-slate-500" title={insight.source.title}>{insight.source.title} · {sourceLabel(insight)} · {insight.origin}</p>
    {linked.length > 0 && <p className="mt-1 truncate text-[10px] text-indigo-200" title={linked.join(', ')}>{linked.join(' · ')}</p>}
    {active?.project && <div className="mt-2 flex flex-wrap gap-2 text-[10px] text-indigo-200">
      <span>{insight.projectIds?.includes(active.project.id) ? 'In' : 'Not in'} {active.project.name}</span>
      <button type="button" disabled={busyId === active.project.id} onClick={() => void assign(active.project!.id, !insight.projectIds?.includes(active.project!.id))}>
        {insight.projectIds?.includes(active.project.id) ? 'Remove from Project' : 'Add to Project'}</button>
    </div>}
    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-white/[0.06] pt-2 text-[10px]">
      <button type="button" onClick={() => void open(false)} className="font-medium text-indigo-200 hover:text-indigo-100">Open source</button>
      {insight.source.type === 'youtube' && insight.timestamp &&
        <button type="button" onClick={() => void open(true)} className="font-medium text-indigo-200 hover:text-indigo-100">Jump to time</button>}
      <button type="button" onClick={() => setChooserOpen((open) => !open)} aria-expanded={chooserOpen}
        className="font-medium text-slate-400 hover:text-indigo-200">Add to Project{insight.projectIds?.length ? ` · ${insight.projectIds.length}` : ''}</button>
      {onAddToContext && <button type="button" onClick={() => onAddToContext(insight.id)}
        className="font-medium text-indigo-200 hover:text-indigo-100">Add to Context</button>}
      {onRemoveFromProject && <button type="button" onClick={() => void remove(onRemoveFromProject)} className="ml-auto text-slate-500 hover:text-amber-200">Remove from project</button>}
      {onRemove && <button type="button" onClick={() => void remove(onRemove)} className="ml-auto text-slate-500 hover:text-amber-200">Remove</button>}
    </div>
    {chooserOpen && <div className="mt-2.5 rounded-lg bg-white/[0.035] p-2.5">
      <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400">Add to Project</p>
      {projects.length ? <div className="max-h-40 space-y-1 overflow-y-auto">
        {projects.map((project) => <label key={project.id} className="flex cursor-pointer items-center gap-2 rounded px-1 py-1 text-[11px] text-slate-200 hover:bg-white/[0.04]">
          <input type="checkbox" checked={Boolean(insight.projectIds?.includes(project.id))} disabled={busyId === project.id}
            onChange={(event) => void assign(project.id, event.target.checked)} className="accent-indigo-400" />
          <span className="min-w-0 truncate">{project.name}</span>
        </label>)}
      </div> : <p className="text-[11px] text-slate-500">No projects yet.</p>}
      <button type="button" onClick={() => onNewProject(insight.id)} className="mt-2 text-[10px] font-medium text-indigo-200 hover:text-indigo-100">+ New Project</button>
    </div>}
    {error && <p role="alert" className="mt-2 text-[10px] text-amber-200">{error}</p>}
  </article>
}
