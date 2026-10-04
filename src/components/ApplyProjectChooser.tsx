import type { AristotleProject } from '../projects/types'

type Props = {
  projects: AristotleProject[]
  onSelect: (project: AristotleProject) => void
  onNew: () => void
  onCancel: () => void
  error?: string
}

export default function ApplyProjectChooser({ projects, onSelect, onNew, onCancel, error }: Props) {
  return <section aria-label="Apply to Project" className="glass-strong material-reflection rounded-xl px-3.5 py-3">
    <div className="flex items-center justify-between gap-2">
      <h2 className="text-[10px] font-semibold uppercase tracking-[0.15em] text-indigo-200">Apply to</h2>
      <button type="button" onClick={onCancel} aria-label="Close project chooser" className="text-[13px] text-slate-500 hover:text-slate-200">×</button>
    </div>
    {projects.length ? <div className="mt-2 max-h-40 space-y-1 overflow-y-auto">
      {projects.map((project) => <button key={project.id} type="button" onClick={() => onSelect(project)}
        className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[11px] text-slate-200 hover:bg-white/[0.06]">
        <span className="text-indigo-300">○</span><span className="truncate">{project.name}</span>
      </button>)}
    </div> : <p className="mt-2 text-[11px] leading-relaxed text-slate-400">Create a Project to apply the current source to your goals and context.</p>}
    <button type="button" onClick={onNew} className="mt-2 text-[11px] font-medium text-indigo-200 hover:text-indigo-100">+ New Project</button>
    {error && <p role="alert" className="mt-2 text-[11px] text-amber-200">{error}</p>}
  </section>
}
