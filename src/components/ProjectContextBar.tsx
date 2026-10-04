import type { AristotleProject } from '../projects/types'
import { useActiveProject } from '../projects/ActiveProjectContext'
import FieldHelp from './FieldHelp'

export default function ProjectContextBar({ projects, useContext, onContext, onVisualize, onChooseApply, onProjectSelect, busy, compact = false }: {
  projects: AristotleProject[]; useContext: boolean; onContext: (enabled: boolean) => void
  onVisualize: () => void; onChooseApply: () => void; busy: boolean
  onProjectSelect?: (id:string)=>void
  compact?: boolean
}) {
  const active = useActiveProject()
  if (!active) return null
  return <section aria-label="Project context" className="project-context card-surface rounded-xl px-3 py-2">
    <div className="flex items-center justify-between gap-2">
      <label className="ui-kicker text-slate-400" htmlFor="active-project">{compact ? 'Project' : 'Project context'}</label>
      {compact && active.project && <label className="flex items-center gap-1.5 text-[10px] text-indigo-200">
        <input type="checkbox" checked={useContext} onChange={(e) => onContext(e.target.checked)} />Use context</label>}
    </div>
    <div className="project-picker glass-soft mt-1" data-active={Boolean(active.projectId)}>
      <span className="project-indicator" aria-hidden="true" />
      <select id="active-project" value={active.projectId ?? ''} onChange={(e) => {void active.select(e.target.value);onProjectSelect?.(e.target.value)}}>
        <option value="">No Project</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select>
    </div>
    {active.project && !compact && <>
      <p className="mt-1 text-[10px] text-slate-500">{active.linkedInsightCount} linked insights · {active.memoryAvailability === 'ready' ? 'Memory connected' : active.memoryAvailability === 'indexing' ? 'Memory indexing' : 'Memory unavailable'}</p>
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2 text-[10px] text-indigo-200">
        <label className="flex items-center gap-1.5"><input type="checkbox" checked={useContext} onChange={(e) => onContext(e.target.checked)} />Use Project Context</label>
        <FieldHelp text="Ask includes this Project’s goals and relevant linked Saved knowledge when enabled. Add Memory items explicitly in Context." />
        <button type="button" disabled={busy} onClick={onVisualize}>Visualize for Project</button>
        <button type="button" onClick={onChooseApply}>Choose another for Apply</button>
      </div>
    </>}
    {active.error && <p role="alert" className="mt-1 text-[10px] text-amber-200">{active.error}</p>}
  </section>
}
