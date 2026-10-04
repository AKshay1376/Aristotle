import type { AristotleSkill, SkillContext } from '../skills/types'

type Props = { context: SkillContext; skills: AristotleSkill[]; selected?: AristotleSkill; busy: boolean;
  instruction: string; onInstruction(value: string): void; onSelect(skill: AristotleSkill): void;
  onRun(): void; onCancel(): void }

export default function SuggestedSkills({ context, skills, selected, busy, instruction, onInstruction,
  onSelect, onRun, onCancel }: Props) {
  if (!context.sourceReady || !skills.length) return null
  return <section aria-label="Suggested actions" className="space-y-2">
    <div className="flex items-center justify-between gap-2">
      <p className="ui-kicker text-slate-400">Suggested</p>
      <span className="truncate text-[10px] text-slate-500">{context.detectedApp.label}</span>
    </div>
    <div className="flex flex-wrap gap-1.5">
      {skills.map(skill => <button key={skill.id} type="button" onClick={() => onSelect(skill)}
        aria-pressed={selected?.id === skill.id}
        className={`suggestion-button rounded-full px-2.5 py-1.5 text-left text-[11px] ${selected?.id === skill.id ? 'text-indigo-100 ring-1 ring-indigo-300/40' : 'text-slate-300'}`}>
        {skill.title}
      </button>)}
    </div>
    {selected && <div className="card-surface rounded-xl p-3 text-[11px] text-slate-300" aria-label="Skill context preview">
      <p className="font-medium text-slate-100">{selected.title}</p>
      <p className="mt-1 text-slate-400">Using: {selected.preview(context)}</p>
      {selected.id === 'gmail.draft-reply' && <label className="mt-2 block text-slate-400">
        Optional reply instruction
        <input value={instruction} onChange={event => onInstruction(event.target.value.slice(0, 500))}
          placeholder="Tone or points to include" className="mt-1 w-full rounded-lg border border-[var(--at-border)] bg-transparent px-2 py-1.5 text-slate-100 outline-none" />
      </label>}
      <div className="mt-2 flex gap-2">
        <button type="button" disabled={busy} onClick={onRun} className="rounded-lg bg-[var(--accent-soft)] px-2.5 py-1.5 font-medium text-indigo-100 disabled:opacity-50">
          {busy ? 'Reading visible view...' : 'Run action'}
        </button>
        <button type="button" onClick={onCancel} className="px-2 py-1.5 text-slate-400">Cancel</button>
      </div>
    </div>}
  </section>
}
