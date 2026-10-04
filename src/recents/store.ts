import { captureStorageScope, onStorageScopeChange } from '../cloud/scope'
import { sanitizeRecentCapture, type RecentActivity, type RecentCapture, type RecentSession } from './model'

export const RECENT_SESSIONS_KEY = 'aristotle_recent_sessions_v1'
export const DEFAULT_RECENT_LIMIT = 75
export interface RecentDriver { get(key:string):Promise<unknown>; set(key:string,value:unknown):Promise<void> }
export const chromeRecentDriver: RecentDriver = {
  async get(key) { return (await chrome.storage.local.get(key))[key] },
  async set(key,value) { await chrome.storage.local.set({[key]:value}) },
}

function parseSessions(input:unknown):RecentSession[] {
  if (!Array.isArray(input)) return []
  return input.slice(0,150).flatMap(item=>{
    if (!item || typeof item !== 'object') return []
    const row=item as Partial<RecentSession>
    if (typeof row.id!=='string' || typeof row.sourceKey!=='string' || typeof row.title!=='string' ||
      typeof row.app!=='string' || typeof row.pageType!=='string' || !Array.isArray(row.activities) ||
      typeof row.createdAt!=='number' || typeof row.updatedAt!=='number' || typeof row.lastOpenedAt!=='number') return []
    try {
      const {id,activities,createdAt,updatedAt,lastOpenedAt,pinned,...capture}=row
      const safe=sanitizeRecentCapture(capture as RecentCapture)
      return [{...safe,id,activities:activities.filter((value):value is RecentActivity=>
        ['Ask','Understand','Skill','Save','Apply','Context','Project','Visualize','Synthesize'].includes(value)).slice(-8),
        createdAt,updatedAt,lastOpenedAt,pinned:Boolean(pinned)} as RecentSession]
    } catch { return [] }
  })
}

export function searchRecentSessions(sessions:readonly RecentSession[], query:string):RecentSession[] {
  const words=query.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean)
  return sessions.filter(session=>words.every(word=>[
    session.title,session.app,session.pageType,session.projectName,session.domain,...session.activities,
    session.skillResultSummary?.title,session.sourceIdentity?.githubRepo,
  ].filter(Boolean).join(' ').toLocaleLowerCase().includes(word)))
}

export function trimRecentSessions(sessions:readonly RecentSession[], limit=DEFAULT_RECENT_LIMIT):RecentSession[] {
  const pinLimit=Math.max(1,Math.floor(limit/4))
  const pinned=sessions.filter(s=>s.pinned).sort((a,b)=>b.updatedAt-a.updatedAt).slice(0,pinLimit)
  const regular=sessions.filter(s=>!s.pinned).sort((a,b)=>b.updatedAt-a.updatedAt).slice(0,Math.max(0,limit-pinned.length))
  return [...pinned,...regular]
}

export function createRecentSessionStore(driver:RecentDriver=chromeRecentDriver, limit=DEFAULT_RECENT_LIMIT,
  storageScope=captureStorageScope) {
  let sessions:RecentSession[]=[]
  let loaded=false
  let loading:Promise<void>|undefined
  let timer:ReturnType<typeof setTimeout>|undefined
  let error=''
  const listeners=new Set<()=>void>()
  const emit=()=>{for(const listener of listeners) listener()}
  const scope=()=>storageScope()
  let currentScope=scope()
  const reset=()=>{clearTimeout(timer);timer=undefined;sessions=[];loaded=false;loading=undefined;error='';currentScope=scope();emit()}
  const unsubscribeScope=onStorageScopeChange(reset)
  const load=()=>{
    if (loading) return loading
    const captured=currentScope
    loading=driver.get(captured.key(RECENT_SESSIONS_KEY)).then(value=>{
      if (!captured.isCurrent()) return
      const stored=trimRecentSessions(parseSessions(value),limit)
      const byKey=new Map(stored.map(s=>[s.sourceKey,s]))
      for(const local of sessions) byKey.set(local.sourceKey,local)
      sessions=trimRecentSessions([...byKey.values()],limit);loaded=true;emit()
    }).catch(()=>{if(captured.isCurrent()){loaded=true;error='Could not load Recent Sessions.';emit()}})
    return loading
  }
  const persist=async()=>{
    clearTimeout(timer);timer=undefined
    await load()
    const captured=currentScope
    try { await driver.set(captured.key(RECENT_SESSIONS_KEY),sessions)
      if(captured.isCurrent()) {error='';emit()} }
    catch {if(captured.isCurrent()){error='Could not save Recent Sessions.';emit()}}
  }
  const schedule=()=>{clearTimeout(timer);timer=setTimeout(()=>{void persist()},350)}
  const mutate=(next:RecentSession[])=>{sessions=trimRecentSessions(next,limit);emit();schedule()}
  return {
    subscribe(listener:()=>void){listeners.add(listener);return()=>{listeners.delete(listener)}},
    snapshot(){return {sessions,loaded,error}},
    load,
    async touch(capture:RecentCapture,activity?:RecentActivity){
      const captured=currentScope
      await load()
      if(!captured.isCurrent())return
      const safe=sanitizeRecentCapture(capture)
      if(!safe.sourceKey || !safe.title) return
      const now=Date.now(),previous=sessions.find(s=>s.sourceKey===safe.sourceKey)
      if(!previous && !activity) return
      const next:RecentSession={...previous,...safe,
        askThread:safe.askThread?.messages.length ? safe.askThread : previous?.askThread,
        analysisSnapshot:safe.analysisSnapshot||previous?.analysisSnapshot,
        skillResultSummary:safe.skillResultSummary||previous?.skillResultSummary,
        reasoningSummary:safe.reasoningSummary||previous?.reasoningSummary,
        visualMode:safe.visualMode||previous?.visualMode,
        id:previous?.id||crypto.randomUUID(),
        activities:activity ? [...new Set([...(previous?.activities||[]),activity])].slice(-8) : previous?.activities||[],
        createdAt:previous?.createdAt||now,updatedAt:now,lastOpenedAt:previous?.lastOpenedAt||now,pinned:previous?.pinned}
      mutate([next,...sessions.filter(s=>s.sourceKey!==safe.sourceKey)])
      return next
    },
    async open(id:string){await load();const found=sessions.find(s=>s.id===id);if(!found)return
      mutate(sessions.map(s=>s.id===id?{...s,lastOpenedAt:Date.now()}:s));return found},
    async pin(id:string){await load();const found=sessions.find(s=>s.id===id);if(!found)return false
      if(!found.pinned && sessions.filter(s=>s.pinned).length>=Math.max(1,Math.floor(limit/4)))return false
      mutate(sessions.map(s=>s.id===id?{...s,pinned:!s.pinned}:s));return true},
    async delete(id:string){await load();mutate(sessions.filter(s=>s.id!==id))},
    async clear(){await load();mutate([])},
    flush:persist,
    reset,
    dispose(){unsubscribeScope();clearTimeout(timer);listeners.clear()},
  }
}

let singleton:ReturnType<typeof createRecentSessionStore>|undefined
export function recentSessionStore(){return singleton??=createRecentSessionStore()}
