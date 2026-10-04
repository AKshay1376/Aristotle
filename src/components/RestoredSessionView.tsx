import type { RecentSession } from '../recents/model'
import Chat from './Chat'
import KnowledgeExplanation from './KnowledgeExplanation'
import { explanationFromGroups } from '../knowledge/adapters'

export default function RestoredSessionView({session,sourceAvailable,showConversation,onOpenSource,onDismiss}:{
  session:RecentSession;sourceAvailable:boolean;showConversation:boolean;onOpenSource():void;onDismiss():void}) {
  const snapshot=session.analysisSnapshot
  const visual=snapshot?explanationFromGroups(session.sourceKey,snapshot.title,snapshot.summary,snapshot.groups):undefined
  return <section aria-label="Restored Recent Session" className="mx-auto max-w-lg space-y-3">
    <div className="card-surface rounded-xl p-3"><div className="flex items-start justify-between gap-2">
      <div><p className="ui-kicker text-indigo-200">Restored · {session.app}</p>
        <h2 className="mt-1 text-[13px] font-semibold text-slate-100">{session.title}</h2></div>
      <button type="button" onClick={onDismiss} aria-label="Close restored session" className="text-[12px] text-slate-400">×</button>
    </div>
      <p className="mt-1 text-[11px] text-slate-400">{sourceAvailable?'Current source matches this session.':'Source unavailable in the current tab. Past results are shown without rereading the page.'}</p>
      {session.projectName&&<p className="mt-1 text-[10px] text-indigo-200">Project: {session.projectName}</p>}
      {!sourceAvailable&&session.url&&<button type="button" onClick={onOpenSource}
        className="mt-2 rounded-lg border border-[var(--at-border)] px-2.5 py-1.5 text-[11px] text-slate-200">Open source</button>}
    </div>
    {snapshot&&visual&&<div className="card-surface rounded-xl p-3"><p className="ui-kicker mb-2 text-slate-400">Previous analysis</p>
      <KnowledgeExplanation key={`${session.id}:${session.visualMode||'normal'}`} data={visual} initialMode={session.visualMode}>
        <p className="text-[12px] leading-relaxed text-slate-200">{snapshot.summary}</p>
        {Object.entries(snapshot.groups).filter(([,items])=>items.length).map(([name,items])=><div key={name} className="mt-2">
          <h3 className="ui-kicker text-slate-400">{name}</h3>
          {items.slice(0,5).map((item,index)=><p key={`${name}:${index}`} className="mt-1 text-[11px] text-slate-300">
            <strong>{item.heading}</strong>{item.body?` · ${item.body}`:''}</p>)}
        </div>)}
      </KnowledgeExplanation>
    </div>}
    {session.skillResultSummary&&!snapshot&&<div className="card-surface rounded-xl p-3 text-[12px] text-slate-200">
      <p className="ui-kicker mb-1 text-slate-400">Previous skill result</p><p>{session.skillResultSummary.summary}</p>
    </div>}
    {session.reasoningSummary&&<div className="card-surface rounded-xl p-3 text-[12px] text-slate-200">
      <p className="ui-kicker mb-1 text-slate-400">Previous {session.reasoningSummary.mode.replaceAll('_',' ')}</p>
      <p>{session.reasoningSummary.summary}</p>
      <p className="mt-1 text-[10px] text-slate-500">Sources: {session.reasoningSummary.sourceTitles.join(' · ')}</p>
    </div>}
    {showConversation&&session.askThread?.messages.length? <Chat messages={session.askThread.messages} status="idle" />:null}
  </section>
}
