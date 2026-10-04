import { useMemo, useState } from 'react'
import type { RecentSession } from '../recents/model'
import { searchRecentSessions } from '../recents/store'

const age=(time:number)=>{const minutes=Math.max(0,Math.floor((Date.now()-time)/60_000))
  return minutes<1?'Just now':minutes<60?`${minutes} min ago`:minutes<1_440?`${Math.floor(minutes/60)} hr ago`:
    minutes<2_880?'Yesterday':`${Math.floor(minutes/1_440)} days ago`}
const label=(session:RecentSession)=>session.app==='youtube'?'YouTube':session.app==='github'?'GitHub':
  session.app==='gmail'?'Gmail':session.app==='product'?'Product':session.app==='x'?'X':
    session.app==='article'?'Article':'Web'

export default function RecentsView({sessions,loaded,error,onRestore,onOpenSource,onAddContext,onPin,onDelete,onClear}:{
  sessions:RecentSession[];loaded:boolean;error?:string;onRestore(session:RecentSession):void;
  onOpenSource(session:RecentSession):void;onAddContext?(session:RecentSession):void;
  onPin(id:string):void;onDelete(id:string):void;onClear():void}) {
  const [query,setQuery]=useState('')
  const [expanded,setExpanded]=useState<string>()
  const [confirmClear,setConfirmClear]=useState(false)
  const results=useMemo(()=>searchRecentSessions(sessions,query),[sessions,query])
  return <section aria-label="Recent Sessions" className="mx-auto max-w-lg space-y-3" onKeyDown={event=>{
    if(event.key==='Escape'){setExpanded(undefined);setConfirmClear(false)} }}>
    <div className="flex items-center justify-between gap-2"><div><h2 className="text-[14px] font-semibold">Recent Sessions</h2>
      <p className="text-[10px] text-slate-500">Temporary working history · stored on this device</p></div>
      {sessions.length>0 && <button type="button" onClick={()=>setConfirmClear(true)} className="text-[10px] text-slate-400 hover:text-slate-100">Clear all</button>}
    </div>
    {confirmClear && <div className="card-surface rounded-xl p-3 text-[11px]" role="alertdialog" aria-label="Clear all Recent Sessions">
      <p>Clear all Recent Sessions? Saved Insights, Projects, and Memory stay intact.</p>
      <div className="mt-2 flex gap-2"><button type="button" onClick={()=>{onClear();setConfirmClear(false);setExpanded(undefined)}}
        className="rounded-lg bg-rose-500/20 px-2.5 py-1.5 text-rose-100">Clear Recents</button>
        <button type="button" onClick={()=>setConfirmClear(false)} className="px-2 py-1.5 text-slate-400">Cancel</button></div>
    </div>}
    <input type="search" value={query} onChange={event=>setQuery(event.target.value)} placeholder="Search Recents"
      aria-label="Search Recent Sessions" className="glass-soft w-full rounded-xl px-3 py-2 text-[12px] text-slate-100 outline-none placeholder:text-slate-500" />
    {error && <p role="alert" className="text-[11px] text-amber-200">{error}</p>}
    {!loaded ? <p className="text-[11px] text-slate-400">Loading Recents…</p> : !sessions.length ?
      <div className="card-surface rounded-xl p-4 text-[12px] text-slate-400">No recent Aristotle sessions yet. Use Aristotle on a page, video, email, repository, or product and your meaningful sessions will appear here.</div>:
      !results.length ? <p className="text-[11px] text-slate-400">No matching sessions.</p> :
        <div className="space-y-2">{results.map(session=><article key={session.id} className="card-surface rounded-xl p-3">
          <div className="flex items-start justify-between gap-2"><button type="button" onClick={()=>setExpanded(id=>id===session.id?undefined:session.id)}
            aria-expanded={expanded===session.id} className="min-w-0 flex-1 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-300">
            <span className="ui-kicker text-indigo-200">{label(session)}{session.pinned?' · Pinned':''}</span>
            <strong className="mt-1 block break-words text-[12px] font-medium text-slate-100">{session.title}</strong>
            <span className="mt-1 block text-[10px] text-slate-400">{session.projectName?`${session.projectName} · `:''}
              {session.askThread?.questionCount?`${session.askThread.questionCount} questions · `:''}{session.activities.slice(-2).join(' · ')}</span>
            <span className="mt-1 block text-[10px] text-slate-500">{age(session.updatedAt)}</span>
          </button><div className="flex shrink-0 gap-1">
            <button type="button" onClick={()=>onPin(session.id)} aria-label={`${session.pinned?'Unpin':'Pin'} ${session.title}`}
              className="rounded-lg px-1.5 py-1 text-[11px] text-slate-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-300">{session.pinned?'★':'☆'}</button>
            <button type="button" onClick={()=>onDelete(session.id)} aria-label={`Delete ${session.title} from Recents`}
              className="rounded-lg px-1.5 py-1 text-[11px] text-slate-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-300">×</button>
          </div></div>
          {expanded===session.id && <div className="mt-2 space-y-1 border-t border-[var(--at-border)] pt-2 text-[11px] text-slate-400">
            <p>{session.pageType.replaceAll('.',' · ')}{session.domain?` · ${session.domain}`:''}</p>
            {session.projectName&&<p>Project: {session.projectName}</p>}
            <p>Activity: {session.activities.join(' · ')}</p>
            {session.contextSummary&&<p>Context: {session.contextSummary.savedInsightIds.length+session.contextSummary.memoryItems.length} pinned items</p>}
            {session.analysisSnapshot&&<p>Last result: {session.analysisSnapshot.kind} analysis</p>}
            {session.skillResultSummary&&<p>Skill: {session.skillResultSummary.title}</p>}
            <div className="flex flex-wrap gap-2 pt-1"><button type="button" onClick={()=>onRestore(session)}
              className="rounded-lg bg-[var(--accent-soft)] px-2.5 py-1.5 font-medium text-indigo-100">Restore Aristotle</button>
              {onAddContext&&(session.reasoningSummary||session.analysisSnapshot||session.skillResultSummary||session.askThread?.messages.some(item=>item.role==='assistant'))&&
                <button type="button" onClick={()=>onAddContext(session)} className="rounded-lg border border-[var(--at-border)] px-2.5 py-1.5 text-slate-200">Add to Context</button>}
              {session.url&&<button type="button" onClick={()=>onOpenSource(session)} className="rounded-lg border border-[var(--at-border)] px-2.5 py-1.5 text-slate-200">Open source</button>}
            </div>
          </div>}
        </article>)}</div>}
  </section>
}
