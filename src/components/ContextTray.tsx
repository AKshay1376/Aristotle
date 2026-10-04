import { useEffect, useRef, useState } from 'react'
import type { ResolvedAristotleContext } from '../context/model'
import { contextCount } from '../context/model'
import type { SavedInsight } from '../saved/types'
import { formatTimestamp } from '../ai/chunking'
import type { RecentSession } from '../recents/model'
import { recentContextExcerpt, reasoningSources } from '../context/model'
import type { ReasoningMode } from '../multiSource/types'

type Props = {
  context: ResolvedAristotleContext
  source?: { title: string; type: string; ready: boolean }
  project?: { id: string; name: string }
  savedInsights: SavedInsight[]
  recentSessions?:RecentSession[]
  openRequest?: number
  onCurrentSource(enabled: boolean): void
  onProject(enabled: boolean): void
  onMemory(enabled: boolean): void
  onRemoveSelection(id: string): void
  onRemoveNearby(id: string): void
  onRemoveSaved(id: string): void
  onRemoveMemory(id: string): void
  onRemoveRecent?(id:string):void
  onToggleItem?(id:string):void
  onPinSelection?(id:string):void
  onAddSaved(id: string): void
  onAddRecent?(session:RecentSession):void
  onOpenMemory?():void
  onReason?(mode:ReasoningMode):void
  onClearTemporary(): void
}

export default function ContextTray({ context, source, project, savedInsights, recentSessions=[], openRequest, onCurrentSource, onProject,
  onMemory, onRemoveSelection, onRemoveNearby, onRemoveSaved, onRemoveMemory,onRemoveRecent,onToggleItem,onPinSelection,
  onAddSaved,onAddRecent,onOpenMemory,onReason,onClearTemporary }: Props) {
  const [open, setOpen] = useState(false)
  const [adding, setAdding] = useState(false)
  const [query, setQuery] = useState('')
  const [category,setCategory]=useState<'saved'|'memory'|'recents'|'project'>('saved')
  const trigger = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const searchRef=useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (!openRequest) return
    setOpen(true); setAdding(false)
    requestAnimationFrame(() => panel.current?.focus())
  }, [openRequest])
  const count = contextCount(context, Boolean(source?.ready), project?.id)
  const selectedIds = new Set(context.manualSources.map(item => item.id))
  const choices = savedInsights.filter(item => !selectedIds.has(item.id) &&
    `${item.title} ${item.source.title}`.toLocaleLowerCase().includes(query.toLocaleLowerCase())).slice(0, 8)
  const recentIds=new Set(context.recentItems.map(item=>item.id))
  const recentChoices=recentSessions.filter(item=>!recentIds.has(item.id)&&recentContextExcerpt(item)&&
    `${item.title} ${item.app} ${item.projectName||''}`.toLocaleLowerCase().includes(query.toLocaleLowerCase())).slice(0,8)
  const enabled=(id:string)=>!context.disabledSourceIds.includes(id)
  const using=reasoningSources(context,source,project).filter(item=>item.enabled)
  const close = () => { setOpen(false); setAdding(false); trigger.current?.focus() }

  return <div className="relative mb-2 min-w-0" onKeyDown={event => {
    if (open && event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close() }
  }}>
    <div className="flex min-w-0 items-center gap-2">
      <button ref={trigger} type="button" aria-controls="aristotle-context-tray" aria-expanded={open}
        onClick={() => { setOpen(value => !value); setAdding(false); if (!open) requestAnimationFrame(() => panel.current?.focus()) }}
        className="glass-soft shrink-0 rounded-full border border-white/10 px-2.5 py-1 text-[10px] font-medium text-indigo-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-300">
        Context · {count}
      </button>
      {context.selections.length > 0 && <span className="min-w-0 truncate text-[10px] text-slate-400">
        {context.selections.length} selected passage{context.selections.length === 1 ? '' : 's'}
      </span>}
      {count>=4&&<span className="min-w-0 truncate text-[10px] text-slate-500">Relevant excerpts are bounded</span>}
    </div>
    {open && <div id="aristotle-context-tray" ref={panel} tabIndex={-1} role="region" aria-label="Ask context"
      className="glass-soft absolute bottom-[calc(100%+8px)] left-0 right-0 z-30 max-h-[min(60vh,420px)] overflow-y-auto overscroll-contain rounded-xl border border-white/15 p-3 shadow-xl focus:outline-none">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-200">Context · {count}</h2>
        <button type="button" onClick={close} aria-label="Close Context Tray" className="rounded px-1.5 py-0.5 text-[12px] text-slate-400 hover:text-slate-100">×</button>
      </div>
      {using.length>0&&<div className="mb-2 rounded-lg border border-[var(--at-border)] px-2.5 py-2 text-[10px] text-slate-300" aria-label="Sources used in next Ask">
        <p className="ui-kicker mb-1 text-slate-400">Using {using.length} sources</p>
        <ul className="space-y-0.5">{using.map(item=><li key={item.id} className="line-clamp-2 break-words">✓ {item.kind.replaceAll('_',' ')} · {item.title}</li>)}</ul>
        {using.length>=4&&<p className="mt-1 text-slate-500">Aristotle will use the most relevant bounded excerpts.</p>}
      </div>}
      {context.selections.length > 0 && <section aria-label="Selected text context" className="mb-3">
        <h3 className="mb-1 text-[10px] font-medium uppercase tracking-[0.1em] text-slate-400">Selected text</h3>
        <div className="space-y-1.5">{context.selections.map(item => <div key={item.id} className="card-surface flex gap-2 rounded-lg px-2.5 py-2">
          <div className="min-w-0 flex-1"><p className="line-clamp-2 break-words text-[11px] leading-4 text-slate-200">“{item.text}”</p>
            <p className="mt-0.5 truncate text-[10px] text-slate-500">{item.sourceTitle}{item.heading ? ` · ${item.heading}` : ''}
              {item.timestampSeconds !== undefined ? ` · ${formatTimestamp(item.timestampSeconds)}` : ''}</p>
            {item.surroundingText && <div className="mt-1 border-t border-white/10 pt-1">
              <p className="line-clamp-2 break-words text-[10px] text-slate-400">Nearby page text: {item.surroundingText}</p>
              <button type="button" onClick={() => onRemoveNearby(item.id)}
                aria-label={`Remove nearby page text for passage from ${item.sourceTitle}`}
                className="mt-0.5 text-[10px] text-indigo-200 hover:text-indigo-100">Remove nearby text</button>
            </div>}
            <div className="mt-1 flex gap-2 text-[10px]"><label><input type="checkbox" checked={enabled(`selection:${item.id}`)}
              onChange={()=>onToggleItem?.(`selection:${item.id}`)} aria-label={`Use selected passage from ${item.sourceTitle}`} /> Use</label>
              <button type="button" onClick={()=>onPinSelection?.(item.id)} aria-label={`${context.pinnedSelectionIds.includes(item.id)?'Unpin':'Pin'} selected passage from ${item.sourceTitle}`}
                className="text-indigo-200">{context.pinnedSelectionIds.includes(item.id)?'Unpin':'Pin for session'}</button></div>
          </div>
          <button type="button" onClick={() => onRemoveSelection(item.id)} aria-label={`Remove selected passage from ${item.sourceTitle}`}
            className="self-start rounded px-1 text-slate-400 hover:text-slate-100">×</button>
        </div>)}</div>
      </section>}
      {source && <section aria-label="Current source context" className="mb-3">
        <h3 className="mb-1 text-[10px] font-medium uppercase tracking-[0.1em] text-slate-400">Current source</h3>
        <label className="card-surface flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-[11px] text-slate-200">
          <input type="checkbox" aria-label="Include Current source in Ask" checked={context.includeCurrentSource}
            onChange={event => onCurrentSource(event.target.checked)} className="accent-indigo-400" />
          <span className="min-w-0 truncate">{source.type} · {source.title}</span>
          {!source.ready && <span className="ml-auto shrink-0 text-[10px] text-slate-500">Loading</span>}
        </label>
      </section>}
      {project && <section aria-label="Project context" className="mb-3">
        <h3 className="mb-1 text-[10px] font-medium uppercase tracking-[0.1em] text-slate-400">Project</h3>
        <label className="card-surface flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-[11px] text-slate-200">
          <input type="checkbox" aria-label={`Include Project ${project.name} in Ask`} checked={context.includeProjectContext}
            onChange={event => onProject(event.target.checked)} className="accent-indigo-400" />
          <span className="min-w-0 truncate">{project.name}</span>
        </label>
        <p className="mt-1 text-[10px] text-slate-500">Includes Project goals and relevant linked Saved knowledge when enabled.</p>
      </section>}
      {context.memoryItems.length > 0 && <section aria-label="Memory context" className="mb-3">
        <div className="mb-1 flex items-center justify-between gap-2">
          <h3 className="text-[10px] font-medium uppercase tracking-[0.1em] text-slate-400">Memory · {context.memoryItems.length}</h3>
          <label className="flex items-center gap-1 text-[10px] text-slate-300"><input type="checkbox" checked={context.includeMemory}
            onChange={event => onMemory(event.target.checked)} aria-label="Include Memory in Ask" className="accent-indigo-400" />Use</label>
        </div>
        <div className="space-y-1.5">{context.memoryItems.map(item => <div key={item.id} className="card-surface flex gap-2 rounded-lg px-2.5 py-2">
          <div className="min-w-0 flex-1"><p className="line-clamp-2 break-words text-[11px] font-medium text-slate-200">{item.title}</p>
            <p className="line-clamp-2 text-[10px] leading-4 text-slate-400">{item.excerpt}</p>
            <p className="truncate text-[10px] text-slate-500">{item.projectName || item.sourceTitle || item.sourceType}</p>
            <label className="mt-1 block text-[10px]"><input type="checkbox" checked={context.includeMemory&&enabled(`memory:${item.id}`)}
              onChange={()=>onToggleItem?.(`memory:${item.id}`)} aria-label={`Use Memory item ${item.title}`} /> Use</label></div>
          <button type="button" onClick={() => onRemoveMemory(item.id)} aria-label={`Remove Memory item ${item.title}`}
            className="self-start rounded px-1 text-slate-400 hover:text-slate-100">×</button>
        </div>)}</div>
      </section>}
      {context.manualSources.length > 0 && <section aria-label="Manual context" className="mb-3">
        <h3 className="mb-1 text-[10px] font-medium uppercase tracking-[0.1em] text-slate-400">Manual context · {context.manualSources.length}</h3>
        <div className="space-y-1.5">{context.manualSources.map(({ id, insight }) => <div key={id} className="card-surface flex gap-2 rounded-lg px-2.5 py-2">
          <div className="min-w-0 flex-1"><p className="line-clamp-2 break-words text-[11px] font-medium text-slate-200">{insight.title}</p>
            <p className="line-clamp-2 text-[10px] leading-4 text-slate-400">{insight.content}</p>
            <p className="truncate text-[10px] text-slate-500">Saved from {insight.source.title} · Pinned for this session</p>
            <label className="mt-1 block text-[10px]"><input type="checkbox" checked={enabled(`saved:${id}`)}
              onChange={()=>onToggleItem?.(`saved:${id}`)} aria-label={`Use Saved Insight ${insight.title}`} /> Use</label></div>
          <button type="button" onClick={() => onRemoveSaved(id)} aria-label={`Remove Saved context ${insight.title}`}
            className="self-start rounded px-1 text-slate-400 hover:text-slate-100">×</button>
        </div>)}</div>
      </section>}
      {context.recentItems.length>0&&<section aria-label="Recent Session context" className="mb-3">
        <h3 className="mb-1 text-[10px] font-medium uppercase tracking-[0.1em] text-slate-400">Recents · {context.recentItems.length}</h3>
        <div className="space-y-1.5">{context.recentItems.map(item=><div key={item.id} className="card-surface flex gap-2 rounded-lg px-2.5 py-2">
          <div className="min-w-0 flex-1"><p className="line-clamp-2 break-words text-[11px] font-medium text-slate-200">{item.title}</p>
            <p className="line-clamp-2 text-[10px] leading-4 text-slate-400">{item.excerpt}</p>
            <p className="text-[10px] text-slate-500">{item.sourceType} · Safe result summary</p>
            <label className="mt-1 block text-[10px]"><input type="checkbox" checked={enabled(`recent:${item.id}`)}
              onChange={()=>onToggleItem?.(`recent:${item.id}`)} aria-label={`Use Recent Session ${item.title}`} /> Use</label></div>
          <button type="button" onClick={()=>onRemoveRecent?.(item.id)} aria-label={`Remove Recent Session ${item.title}`}
            className="self-start rounded px-1 text-slate-400">×</button>
        </div>)}</div>
      </section>}
      {count === 0 && <p className="mb-2 text-[11px] text-slate-400">
        {source?.ready === false && context.includeCurrentSource ? 'Current source is loading.' :
          'No context is enabled. Add an item or enable Current source.'}
      </p>}
      <div className="flex flex-wrap items-center gap-3 border-t border-white/10 pt-2 text-[10px]">
        <button type="button" aria-expanded={adding} onClick={() => {setAdding(value=>!value);requestAnimationFrame(()=>searchRef.current?.focus())}}
          className="font-medium text-indigo-200 hover:text-indigo-100">+ Add source</button>
        {(context.selections.length > 0 || context.recentItems.length > 0) && <button type="button" onClick={onClearTemporary} className="text-slate-400 hover:text-slate-200">Clear temporary context</button>}
      </div>
      {adding && <div className="mt-2 rounded-lg border border-white/10 bg-[var(--at-surface)] p-2" aria-label="Add source picker">
        <div className="mb-2 flex flex-wrap gap-1">{(['saved','memory','recents','project'] as const).map(item=><button key={item} type="button"
          aria-pressed={category===item} onClick={()=>setCategory(item)}
          className={`rounded-lg px-2 py-1 text-[10px] ${category===item?'bg-[var(--accent-soft)] text-indigo-100':'text-slate-400'}`}>{item[0].toUpperCase()+item.slice(1)}</button>)}</div>
        {(category==='saved'||category==='recents')&&<label className="block text-[10px] text-slate-400">Search {category}
          <input ref={searchRef} type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Find a source"
            className="mt-1 w-full rounded-md border border-white/10 bg-transparent px-2 py-1.5 text-[11px] text-slate-100" />
        </label>}
        {category==='saved'&&<div className="mt-1 max-h-32 space-y-1 overflow-y-auto">
          {choices.map(item => <button key={item.id} type="button" onClick={() => onAddSaved(item.id)}
            aria-label={`Add Saved Insight ${item.title} to context`}
            className="block w-full truncate rounded px-2 py-1 text-left text-[11px] text-slate-200 hover:bg-white/[0.07]">+ {item.title}</button>)}
          {!choices.length && <p className="px-2 py-1 text-[10px] text-slate-500">No other Saved Insights match.</p>}
        </div>}
        {category==='recents'&&<div className="mt-1 max-h-32 space-y-1 overflow-y-auto">
          {recentChoices.map(item=><button key={item.id} type="button" onClick={()=>onAddRecent?.(item)}
            aria-label={`Add Recent Session ${item.title} to context`}
            className="block w-full truncate rounded px-2 py-1 text-left text-[11px] text-slate-200 hover:bg-white/[0.07]">+ {item.title}</button>)}
          {!recentChoices.length&&<p className="px-2 py-1 text-[10px] text-slate-500">No safe Recent results match.</p>}
        </div>}
        {category==='memory'&&<div className="space-y-2 text-[10px] text-slate-400"><p>Search Memory and choose Add to Context on a result.</p>
          <button type="button" onClick={()=>{close();onOpenMemory?.()}} className="text-indigo-200">Open Memory search</button></div>}
        {category==='project'&&<div className="text-[10px] text-slate-400">{project?<label><input type="checkbox"
          checked={context.includeProjectContext} onChange={event=>onProject(event.target.checked)} /> Use {project.name}</label>:
          'Select an Active Project first.'}</div>}
      </div>}
      {count>=2&&onReason&&<div className="mt-2 border-t border-white/10 pt-2"><p className="ui-kicker mb-1 text-slate-400">Reason across sources</p>
        <div className="flex flex-wrap gap-1">{([['synthesize','Synthesize'],['compare','Compare'],['agreements','Agreements'],
          ['disagreements','Disagreements'],['patterns','Patterns'],['action_plan','Action plan']] as const).map(([mode,label])=>
          <button key={mode} type="button" onClick={()=>{close();onReason(mode)}}
            className="rounded-lg border border-[var(--at-border)] px-2 py-1 text-[10px] text-indigo-100">{label}</button>)}</div></div>}
    </div>}
  </div>
}
