import { useEffect, useState } from 'react'
import { projectInsightCount, projectInsights } from '../projects/relations'
import type { AristotleProject, ProjectFields } from '../projects/types'
import type { SavedInsight } from '../saved/types'
import ProjectForm from './ProjectForm'
import SavedInsightCard from './SavedInsightCard'

type Props = {
  projects: AristotleProject[]
  insights: SavedInsight[]
  status: 'loading' | 'ready' | 'error'
  error?: string
  selectedId?: string
  onSelect: (id?: string) => void
  createMode: boolean
  onCreateMode: (enabled: boolean) => void
  onCreate: (fields: ProjectFields) => Promise<boolean>
  onUpdate: (id: string, fields: ProjectFields) => Promise<boolean>
  onDelete: (id: string) => Promise<boolean>
  onAssign: (insightId: string, projectId: string, included: boolean) => Promise<boolean>
  onNewProject: (insightId: string) => void
  currentTabId?: number
  currentVideoId?: string
}

export default function ProjectsView({ projects, insights, status, error, selectedId, onSelect, createMode, onCreateMode,
  onCreate, onUpdate, onDelete, onAssign, onNewProject, currentTabId, currentVideoId }: Props) {
  const [editing, setEditing] = useState(false)
  const [actionError, setActionError] = useState('')
  useEffect(() => { setEditing(false); setActionError('') }, [selectedId])
  const project = projects.find((item) => item.id === selectedId)

  const deleteSelected = async () => {
    if (!project || !window.confirm(`Delete “${project.name}”? Saved insights will remain in Saved.`)) return
    const ok = await onDelete(project.id)
    setActionError(ok ? '' : 'Could not delete this project.')
    if (ok) onSelect(undefined)
  }

  return <section aria-label="Projects" className="mx-auto w-full max-w-lg">
    {status === 'loading' && <p role="status" className="text-xs text-slate-400">Loading Projects...</p>}
    {status === 'error' && <p role="alert" className="text-xs text-amber-200">{error}</p>}
    {status === 'ready' && createMode && <ProjectForm onSave={onCreate} onCancel={() => onCreateMode(false)} />}
    {status === 'ready' && !createMode && project && <>
      <button type="button" onClick={() => onSelect(undefined)} className="mb-3 text-[11px] text-slate-400 hover:text-slate-200">← All Projects</button>
      {editing ? <ProjectForm key={project.id} project={project}
        onSave={async (fields) => { const ok = await onUpdate(project.id, fields); if (ok) setEditing(false); return ok }}
        onCancel={() => setEditing(false)} /> : <>
        <div className="card-surface rounded-xl p-3.5">
          <h2 className="break-words text-[15px] font-semibold text-slate-100">{project.name}</h2>
          {project.type && <p className="mt-1 text-[10px] uppercase tracking-[0.12em] text-indigo-200">{project.type}</p>}
          {project.description && <p className="mt-2 text-[11px] leading-[1.55] text-slate-300">{project.description}</p>}
          {project.goals?.length && <div className="mt-3"><h3 className="text-[10px] font-semibold uppercase tracking-[0.13em] text-slate-500">Goals</h3>
            <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[11px] leading-[1.5] text-slate-300">{project.goals.map((goal) => <li key={goal}>{goal}</li>)}</ul></div>}
          {project.context && <div className="mt-3"><h3 className="text-[10px] font-semibold uppercase tracking-[0.13em] text-slate-500">Context</h3>
            <p className="mt-1.5 whitespace-pre-wrap text-[11px] leading-[1.55] text-slate-300">{project.context}</p></div>}
          <div className="mt-3 flex gap-3 border-t border-white/[0.06] pt-2.5 text-[10px]">
            <button type="button" onClick={() => setEditing(true)} className="font-medium text-indigo-200 hover:text-indigo-100">Edit Project</button>
            <button type="button" onClick={() => void deleteSelected()} className="text-slate-500 hover:text-amber-200">Delete Project</button>
          </div>
        </div>
        <div className="mb-2 mt-5 flex items-center gap-2"><h3 className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-300">Saved Knowledge</h3>
          <span className="text-[10px] text-slate-500">· {projectInsightCount(project.id, insights)}</span></div>
        {projectInsights(project.id, insights).length ? <div className="space-y-2.5">
          {projectInsights(project.id, insights).map((insight) => <SavedInsightCard key={insight.id} insight={insight} projects={projects}
            onAssign={onAssign} onNewProject={onNewProject} onRemoveFromProject={() => onAssign(insight.id, project.id, false)}
            currentTabId={currentTabId} currentVideoId={currentVideoId} />)}
        </div> : <p className="text-[11px] leading-relaxed text-slate-500">No saved insights in this project yet. Add one from Saved.</p>}
      </>}
    </>}
    {status === 'ready' && !createMode && !project && <>
      <div className="mb-4 flex items-center justify-between"><h2 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-300">Projects</h2>
        <button type="button" onClick={() => onCreateMode(true)} className="text-[11px] font-medium text-indigo-200 hover:text-indigo-100">+ New Project</button></div>
      {projects.length ? <div className="space-y-2.5">{projects.map((item) =>
        <button key={item.id} type="button" onClick={() => onSelect(item.id)} className="card-surface w-full rounded-xl px-3.5 py-3 text-left hover:bg-white/[0.05]">
          <span className="block truncate text-[12px] font-medium text-slate-100">{item.name}</span>
          {item.description && <span className="mt-1 block truncate text-[11px] text-slate-400">{item.description}</span>}
          <span className="mt-1.5 block text-[10px] text-slate-500">{projectInsightCount(item.id, insights)} saved insights</span>
        </button>)}</div> : <p className="card-surface rounded-xl px-4 py-5 text-center text-xs text-slate-400">Create a project to organize your saved knowledge.</p>}
    </>}
    {status !== 'error' && (error || actionError) && <p role="alert" className="mt-3 text-xs text-amber-200">{actionError || error}</p>}
  </section>
}
