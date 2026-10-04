import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { GLASS_INTENSITIES, THEME_IDS, themeName, type GlassIntensity, type ThemeId } from '../appearance/themes'
import { availableCommands, searchCommands, type CommandActions, type CommandState, type CommandSubmenu } from '../commands/registry'
import { escapeDestination, moveActiveIndex, shouldOfferAsk } from '../commands/navigation'
import { projectChoices } from '../commands/options'
import type { AristotleProject } from '../projects/types'

type Choice = { id: string; title: string; description?: string; group?: string; run(): void | CommandSubmenu }
type Props = {
  open: boolean
  state: CommandState
  actions: CommandActions
  projects: AristotleProject[]
  activeProjectId?: string
  onSwitchProject(id: string): void
  onTheme(id: ThemeId): void
  onGlass(id: GlassIntensity): void
  onAsk(query: string): void
  onClose(): void
}

export default function CommandPalette({ open, state, actions, projects, activeProjectId,
  onSwitchProject, onTheme, onGlass, onAsk, onClose }: Props) {
  const [query, setQuery] = useState('')
  const [submenu, setSubmenu] = useState<CommandSubmenu>()
  const [active, setActive] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  const dialog = useRef<HTMLDivElement>(null)
  const previousFocus = useRef<HTMLElement | null>(null)

  useEffect(() => {
    if (!open) return
    previousFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    setQuery(''); setSubmenu(undefined); setActive(0)
    requestAnimationFrame(() => input.current?.focus())
    return () => { if (previousFocus.current?.isConnected) previousFocus.current.focus() }
  }, [open])

  const choices = useMemo<Choice[]>(() => {
    if (submenu === 'projects') return projectChoices(projects, activeProjectId, query).map(project => ({
      id: `project:${project.id || 'none'}`, title: project.title, description: project.active ? 'Active' : undefined,
      run: () => onSwitchProject(project.id),
    }))
    if (submenu === 'themes') return THEME_IDS.filter(id => themeName(id).toLocaleLowerCase().includes(query.toLocaleLowerCase()))
      .map(id => ({ id: `theme:${id}`, title: themeName(id), run: () => onTheme(id) }))
    if (submenu === 'glass') return GLASS_INTENSITIES.filter(id => id.includes(query.toLocaleLowerCase()))
      .map(id => ({ id: `glass:${id}`, title: id[0].toUpperCase() + id.slice(1), run: () => onGlass(id) }))
    return searchCommands(availableCommands(state), query).map(command => ({
      id: command.id, title: command.title, description: command.description, group: command.group,
      run: () => command.execute(actions),
    }))
  }, [submenu, query, state, actions, projects, activeProjectId, onSwitchProject, onTheme, onGlass])
  const askFallback = shouldOfferAsk(query, choices.length, submenu)
  const rowCount = choices.length + Number(askFallback)
  const close = () => { setSubmenu(undefined); onClose() }
  const run = (choice?: Choice) => {
    if (askFallback) { const question = query.trim(); close(); onAsk(question); return }
    if (!choice) return
    const next = choice.run()
    if (next) { setSubmenu(next); setQuery(''); setActive(0); requestAnimationFrame(() => input.current?.focus()) }
    else close()
  }
  const keyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault(); event.stopPropagation()
      if (escapeDestination(submenu) === 'back') { setSubmenu(undefined); setQuery(''); setActive(0); input.current?.focus() }
      else close()
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault(); setActive(index => moveActiveIndex(index, rowCount, event.key === 'ArrowDown' ? 1 : -1))
    } else if (event.key === 'Enter' && event.target === input.current) {
      event.preventDefault(); run(choices[active])
    } else if (event.key === 'Tab') {
      const focusables = [...(dialog.current?.querySelectorAll<HTMLElement>('button:not([disabled]),input:not([disabled])') ?? [])]
      const first = focusables[0], last = focusables.at(-1)
      if (event.shiftKey && document.activeElement === first && last) { event.preventDefault(); last.focus() }
      else if (!event.shiftKey && document.activeElement === last && first) { event.preventDefault(); first.focus() }
    }
  }
  if (!open) return null
  return <div className="absolute inset-0 z-[90] flex items-start justify-center bg-black/55 px-2.5 pt-12" onMouseDown={event => {
    if (event.target === event.currentTarget) close()
  }}>
    <div ref={dialog} role="dialog" aria-modal="true" aria-label="Aristotle Command Palette" onKeyDown={keyDown}
      className="glass-strong material-reflection flex max-h-[min(75vh,520px)] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-[var(--at-border-interactive)] shadow-2xl">
      <div className="flex items-center gap-2 border-b border-[var(--at-border)] px-3 py-2.5">
        {submenu && <button type="button" aria-label="Back to commands" onClick={() => { setSubmenu(undefined); setQuery(''); setActive(0) }}
          className="rounded-md px-1.5 py-1 text-[12px] text-slate-300">←</button>}
        <span aria-hidden="true" className="text-[16px] text-indigo-200">✦</span>
        <input ref={input} type="search" role="combobox" aria-expanded="true" aria-controls="aristotle-command-list"
          aria-activedescendant={rowCount ? `aristotle-command-${active}` : undefined}
          aria-label={submenu ? `Search ${submenu}` : 'Search Aristotle commands or ask a question'}
          value={query} onChange={event => { setQuery(event.target.value); setActive(0) }}
          placeholder={submenu ? `Search ${submenu}...` : 'Ask or run a command...'}
          className="min-w-0 flex-1 bg-transparent text-[13px] text-slate-100 outline-none placeholder:text-slate-500" />
        <button type="button" onClick={close} aria-label="Close Command Palette"
          className="rounded-md px-1.5 py-1 text-[12px] text-slate-400">Esc</button>
      </div>
      <div id="aristotle-command-list" role="listbox" aria-label={submenu ? `${submenu} choices` : 'Commands'}
        className="min-h-0 overflow-y-auto overscroll-contain p-1.5">
        {!query && !submenu && <p className="px-2 py-1 text-[10px] uppercase tracking-[0.12em] text-slate-500">Suggested · Context {state.contextCount}</p>}
        {choices.map((choice, index) => <div key={choice.id} role="presentation">
          {!query && !submenu && choice.group !== choices[index - 1]?.group &&
            <p className="px-2.5 pb-0.5 pt-2 text-[10px] uppercase tracking-[0.12em] text-slate-500">{choice.group}</p>}
          <button id={`aristotle-command-${index}`} role="option" aria-selected={active === index}
            type="button" onMouseEnter={() => setActive(index)} onClick={() => run(choice)}
            className={`flex w-full min-w-0 items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-[12px] ${active === index ? 'bg-[var(--accent-soft)] text-slate-100' : 'text-slate-300 hover:bg-[var(--at-surface-raised)]'}`}>
            <span className="min-w-0"><span className="block truncate font-medium">{choice.title}</span>
              {choice.description && <span className="block truncate text-[10px] text-slate-500">{choice.description}</span>}</span>
            {choice.group && <span className="shrink-0 text-[10px] text-slate-500">{choice.group}</span>}
          </button>
        </div>)}
        {askFallback &&
          <button id="aristotle-command-0" role="option" aria-selected="true" type="button" onClick={() => run()}
            className="w-full break-words rounded-lg bg-[var(--accent-soft)] px-2.5 py-2 text-left text-[12px] text-slate-100">
            Ask Aristotle: “{query.trim()}”</button>}
        {!choices.length && !askFallback && <p className="px-2.5 py-3 text-[11px] text-slate-400">No matching {submenu ?? 'commands'}.</p>}
      </div>
      <p className="border-t border-[var(--at-border)] px-3 py-1.5 text-[10px] text-slate-500">↑ ↓ navigate · Enter run · Esc {submenu ? 'back' : 'close'}</p>
    </div>
  </div>
}
