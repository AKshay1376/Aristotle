import { useEffect, useRef, useState } from 'react'
import { formatTimestamp } from '../ai/chunking'
import type { AristotleProject } from '../projects/types'
import { askSavedMemory, searchMemory } from '../memory/client'
import type { MemoryAnswer, MemoryHit } from '../memory/types'
import { useActiveProject } from '../projects/ActiveProjectContext'
import FieldHelp from './FieldHelp'
import KnowledgeExplanation from './KnowledgeExplanation'
import { memoryExplanation } from '../knowledge/adapters'
import type { SavedInsightDraft } from '../saved/types'
import { analysisDraft } from '../saved/create'
import { getYouTubeVideoId } from '../youtube/getVideoId'
import { captureStorageScope } from '../cloud/scope'

function openSource(hit: MemoryHit) {
  if (!hit.sourceUrl) return
  try {
    const url = new URL(hit.sourceUrl)
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return
    if (hit.timestampSeconds !== undefined && /(^|\.)youtube\.com$|(^|\.)youtu\.be$/.test(url.hostname)) {
      url.searchParams.set('t', String(Math.floor(hit.timestampSeconds)))
    }
    void chrome.tabs.create({ url: url.href })
  } catch { /* Ignore malformed historical source links. */ }
}

function MemoryCard({ hit, onAddToContext }: { hit: MemoryHit; onAddToContext?: (hit: MemoryHit) => void }) {
  const kind = hit.sourceType === 'project_context' ? 'Project context' :
    hit.sourceType === 'applied_result' ? 'Applied result' : 'Saved insight'
  return <article className="card-surface rounded-xl px-3.5 py-3">
    <div className="flex items-start justify-between gap-2">
      <h3 className="text-[12px] font-semibold leading-5 text-slate-100">{hit.title}</h3>
      <span className="shrink-0 text-[10px] text-slate-500">{kind}</span>
    </div>
    <p className="mt-1 line-clamp-3 text-[11px] leading-[1.55] text-slate-400">{hit.snippet}</p>
    <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[10px] text-slate-500">
      {hit.projectName && <span>{hit.projectName}</span>}
      {hit.sourceTitle && <span>Source: {hit.sourceTitle}</span>}
      {hit.timestampSeconds !== undefined && <span className="rounded-full bg-white/[0.07] px-1.5 py-0.5 text-indigo-200">{formatTimestamp(hit.timestampSeconds)}</span>}
      {hit.sourceUrl && <button type="button" onClick={() => openSource(hit)} className="text-indigo-300 hover:text-indigo-100">Open source</button>}
      {onAddToContext && <button type="button" onClick={() => onAddToContext(hit)} className="text-indigo-300 hover:text-indigo-100">Add to Context</button>}
    </div>
  </article>
}

export default function MemoryView({ userId, configured = true, cloudStatus, projects, memoryStatus, onSave, onAddToContext }: { userId?: string;
  configured?: boolean; cloudStatus?: 'local' | 'syncing' | 'synced' | 'offline' | 'error'; projects: AristotleProject[];
  memoryStatus: 'idle' | 'indexing' | 'ready' | 'unavailable'; onSave?: (draft: SavedInsightDraft) => Promise<unknown>;
  onAddToContext?: (hit: MemoryHit) => void }) {
  const projectContext = useActiveProject()
  const [query, setQuery] = useState('')
  const [projectId, setProjectId] = useState('')
  const effectiveProjectId = projectId === '@active' ? projectContext?.projectId : projects.some((p) => p.id === projectId) ? projectId : undefined
  const [loading, setLoading] = useState(false)
  const [loadingMode, setLoadingMode] = useState<'search' | 'ask'>('search')
  const [error, setError] = useState('')
  const [searched, setSearched] = useState(false)
  const [hits, setHits] = useState<MemoryHit[]>([])
  const [answer, setAnswer] = useState<MemoryAnswer>()
  const active = useRef<AbortController | undefined>(undefined)
  useEffect(() => () => active.current?.abort(), [])
  useEffect(() => { active.current?.abort(); setHits([]); setAnswer(undefined); setSearched(false); setLoading(false); setError('') }, [userId, effectiveProjectId])
  useEffect(() => { setProjectId(''); setQuery('') }, [userId])
  useEffect(() => { if (projectId && !effectiveProjectId) setProjectId('') }, [projectId, effectiveProjectId])

  const run = async (mode: 'search' | 'ask') => {
    if (!query.trim() || query.trim().length < 3) { setError('Enter at least three characters.'); return }
    active.current?.abort()
    const controller = new AbortController()
    active.current = controller
    setLoading(true); setLoadingMode(mode); setError(''); setSearched(true); setHits([]); setAnswer(undefined)
    try {
      const input = { query: query.trim(), ...(effectiveProjectId ? { projectId: effectiveProjectId } : {}), limit: 12 }
      if (mode === 'search') {
        const result = await searchMemory(input, controller.signal)
        if (!controller.signal.aborted && active.current === controller) setHits(result)
      } else {
        const result = await askSavedMemory(input, controller.signal)
        if (!controller.signal.aborted && active.current === controller) setAnswer(result)
      }
    } catch (cause) {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Memory search failed.')
    } finally { if (active.current === controller) setLoading(false) }
  }

  return <div className="mx-auto flex max-w-lg flex-col gap-3">
    <div><h2 className="text-[13px] font-semibold text-slate-100">Memory</h2>
      <p className="mt-0.5 text-[11px] text-slate-500">Search knowledge you chose to save.</p></div>
    {!configured ? <p className="card-surface rounded-xl px-3 py-3 text-[11px] text-slate-400">Cloud Memory is not configured. Local Saved Insights remain available.</p> :
      !userId ? <p className="card-surface rounded-xl px-3 py-3 text-[11px] text-slate-400">Sign in to search synced knowledge. Local Saved Insights remain available.</p> : <>
      <div className="card-surface rounded-xl p-3">
        <p className="mb-1 text-[10px] text-slate-500">Memory search <FieldHelp text="Search knowledge you intentionally saved." /></p>
        <input aria-label="Search your knowledge" value={query} onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => { if (event.key === 'Enter') void run('search') }} placeholder="Search your knowledge..."
          className="w-full bg-transparent text-[12px] text-slate-100 outline-none placeholder:text-slate-600" />
        <div className="mt-3 flex items-center justify-between gap-2 border-t border-white/[0.07] pt-2.5">
          <select aria-label="Memory project" value={projectId} onChange={(event) => setProjectId(event.target.value)}
            className="max-w-[55%] bg-[var(--at-surface)] text-[11px] text-slate-400 outline-none">
            <option value="">All memory</option>
            {projectContext?.project && <option value="@active">This Project · {projectContext.project.name}</option>}
            {projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
          </select>
          <div className="flex gap-3 text-[11px]"><button disabled={loading} type="button" onClick={() => void run('search')} className="text-indigo-200 disabled:opacity-50">Search</button>
            <button disabled={loading} type="button" onClick={() => void run('ask')} className="text-indigo-200 disabled:opacity-50">Ask memory</button></div>
        </div>
      </div>
      {memoryStatus === 'indexing' && <p className="text-[10px] text-slate-500">Indexing saved knowledge...</p>}
      {cloudStatus === 'offline' && <p role="status" className="text-[10px] text-amber-200">Cloud Memory is offline. Local Saved Insights remain available.</p>}
      {memoryStatus === 'unavailable' && <p className="text-[10px] text-amber-200">Memory indexing unavailable. Saved items are still available.</p>}
      {loading && <p role="status" className="text-[11px] text-slate-400">{loadingMode === 'ask' ? 'Retrieving saved context and generating…' : 'Searching saved knowledge…'}</p>}
      {error && <p role="alert" className="text-[11px] text-amber-200">{error}</p>}
      {answer && <section className="card-surface rounded-xl px-3.5 py-3">
        <h3 className="text-[10px] font-semibold uppercase tracking-[0.12em] text-indigo-200">Answer from saved knowledge</h3>
        <KnowledgeExplanation data={memoryExplanation(`memory:${query}:${effectiveProjectId || 'all'}:${answer.content.slice(0, 100)}`, answer)}
          canOpenReference={(ref) => Boolean(answer.citations.find((h) => `memory-${h.id}` === ref.id)?.sourceUrl)}
          onReference={(ref) => { const hit = answer.citations.find((h) => `memory-${h.id}` === ref.id); if (hit) openSource(hit) }}>
          <p className="mt-2 whitespace-pre-wrap text-[12px] leading-[1.6] text-slate-200">{answer.content}</p>
        </KnowledgeExplanation>
        {onSave && answer.citations.find((h) => h.sourceUrl) && <button type="button" className="knowledge-ref" onClick={() => {
          const scope = captureStorageScope()
          const hit = answer.citations.find((h) => h.sourceUrl)!
          const videoId = getYouTubeVideoId(hit.sourceUrl!)
          const content = [answer.content, ...answer.citations.map((h) => `Saved evidence: ${h.title}${h.sourceUrl ? ` (${h.sourceUrl})` : ''}`)].join('\n')
          void onSave(analysisDraft({ type: videoId ? 'youtube' : 'webpage', title: hit.sourceTitle || hit.title, url: hit.sourceUrl!, ...(videoId ? { videoId } : {}) },
            'Answer from saved knowledge', content, videoId ? hit.timestampSeconds : undefined)).then((result) => { if (scope.isCurrent() && !result) setError('Could not save Memory answer.') }).catch(() => { if (scope.isCurrent()) setError('Could not save Memory answer.') })
        }}>Save answer as knowledge</button>}
        {answer.citations.length > 0 && <div className="mt-3 space-y-2 border-t border-white/[0.07] pt-2">
          {answer.citations.map((hit) => <div key={hit.id} className="text-[10px] text-slate-400">
            <span>{hit.sourceType === 'project_context' ? 'Project context' : hit.sourceTitle || hit.title}</span>
            {hit.timestampSeconds !== undefined && <span> · {formatTimestamp(hit.timestampSeconds)}</span>}
            {hit.sourceUrl && <button type="button" onClick={() => openSource(hit)} className="ml-2 text-indigo-300">Open</button>}
          </div>)}
        </div>}
      </section>}
      {hits.map((hit) => <MemoryCard key={hit.id} hit={hit} onAddToContext={onAddToContext} />)}
      {searched && !loading && !error && !answer && hits.length === 0 && <p className="text-[11px] text-slate-500">No saved knowledge matched this search.</p>}
    </>}
  </div>
}
