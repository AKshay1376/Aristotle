import { useId, useState, type FormEvent } from 'react'
import type { AristotleProject, ProjectFields } from '../projects/types'
import FieldHelp from './FieldHelp'

type Props = {
  project?: AristotleProject
  onSave: (fields: ProjectFields) => Promise<boolean>
  onCancel: () => void
}

const fieldClass = 'mt-1 w-full rounded-lg border border-white/[0.1] bg-white/[0.035] px-2.5 py-2 text-[12px] text-slate-100 placeholder:text-slate-600 focus:border-indigo-300/40 focus:outline-none'

export default function ProjectForm({ project, onSave, onCancel }: Props) {
  const goalsId = useId()
  const contextId = useId()
  const [name, setName] = useState(project?.name ?? '')
  const [type, setType] = useState(project?.type ?? '')
  const [description, setDescription] = useState(project?.description ?? '')
  const [goals, setGoals] = useState(project?.goals?.join('\n') ?? '')
  const [context, setContext] = useState(project?.context ?? '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!name.trim()) { setError('Project name is required.'); return }
    setSaving(true)
    setError('')
    const fields: ProjectFields = {
      name: name.trim(),
      ...(type.trim() ? { type: type.trim() } : {}),
      ...(description.trim() ? { description: description.trim() } : {}),
      ...(goals.trim() ? { goals: goals.split(/\r?\n/).map((goal) => goal.trim()).filter(Boolean) } : {}),
      ...(context.trim() ? { context: context.trim() } : {}),
    }
    const ok = await onSave(fields)
    setSaving(false)
    if (!ok) setError('Could not save this project. Check the fields and try again.')
  }

  return <form onSubmit={(event) => void submit(event)} className="card-surface space-y-3 rounded-xl p-3.5">
    <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-indigo-200">{project ? 'Edit Project' : 'New Project'}</h2>
    <label className="block text-[11px] text-slate-400">Name <span className="text-indigo-200">*</span>
      <input autoFocus required maxLength={120} value={name} onChange={(event) => setName(event.target.value)} className={fieldClass} placeholder="Amari Chocolatier" />
    </label>
    <label className="block text-[11px] text-slate-400">Type
      <input maxLength={100} value={type} onChange={(event) => setType(event.target.value)} className={fieldClass} placeholder="Ecommerce" />
    </label>
    <label className="block text-[11px] text-slate-400">Description
      <textarea rows={2} maxLength={1000} value={description} onChange={(event) => setDescription(event.target.value)} className={fieldClass} placeholder="What is this project about?" />
    </label>
    <label htmlFor={goalsId} className="block text-[11px] text-slate-400">Goals <span className="text-slate-600">· one per line</span><FieldHelp text="What outcome are you trying to achieve?" />
      <textarea id={goalsId} rows={3} maxLength={9000} value={goals} onChange={(event) => setGoals(event.target.value)} className={fieldClass} placeholder={'Improve conversion rate\nIncrease margin'} />
    </label>
    <label htmlFor={contextId} className="block text-[11px] text-slate-400">Context <FieldHelp text="Background Aristotle should know when applying knowledge." />
      <textarea id={contextId} rows={3} maxLength={5000} value={context} onChange={(event) => setContext(event.target.value)} className={fieldClass} placeholder="Facts and context you choose to keep here." />
    </label>
    {error && <p role="alert" className="text-[11px] text-amber-200">{error}</p>}
    <div className="flex items-center gap-3 pt-1">
      <button type="submit" disabled={saving} className="rounded-lg bg-indigo-300/15 px-3 py-2 text-[11px] font-medium text-indigo-100 hover:bg-indigo-300/25 disabled:opacity-60">{saving ? 'Saving...' : project ? 'Save changes' : 'Create Project'}</button>
      <button type="button" onClick={onCancel} className="text-[11px] text-slate-400 hover:text-slate-200">Cancel</button>
    </div>
  </form>
}
