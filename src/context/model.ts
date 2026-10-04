import type { SelectionContext } from '../selection/types'
import { normalizeSelection, sameSelectionPage } from '../selection/types'
import type { SavedInsight, SavedSource } from '../saved/types'
import type { MemoryHit } from '../memory/types'
import type { RecentSession } from '../recents/model'

export interface ContextMemoryItem {
  id: string
  title: string
  excerpt: string
  sourceTitle?: string
  sourceUrl?: string
  sourceType: MemoryHit['sourceType']
  projectId?: string
  projectName?: string
  timestampSeconds?: number
}

export interface ContextManualSource {
  id: string
  kind: 'saved_insight'
  pinned: true
}
export interface ContextRecentItem {
  id: string; title: string; excerpt: string; sourceType: string; sourceUrl?: string
  sourceIdentity: string; addedAt: number
}
export type ReasoningSourceKind = 'current_source' | 'selection' | 'saved_insight' | 'memory' | 'recent_session' | 'project'
export interface ReasoningSource {
  id: string; kind: ReasoningSourceKind; title: string; content: string; sourceType?: string
  sourceUrl?: string; sourceIdentity?: string; enabled: boolean; pinned?: boolean; addedAt: number
  reference?: Pick<AskContextEvidence,'heading'|'postId'|'productId'|'timestampSeconds'>
}

// The active Project and current source are derived from their existing owners.
// This is the only state store for Ask context choices and session-only items.
export interface AristotleContext {
  selections: SelectionContext[]
  includeCurrentSource: boolean
  includeProjectContext: boolean
  includeMemory: boolean
  memoryItems: ContextMemoryItem[]
  manualSources: ContextManualSource[]
  recentItems: ContextRecentItem[]
  disabledSourceIds: string[]
  pinnedSelectionIds: string[]
}

export interface AskContextEvidence {
  id: string
  title: string
  excerpt: string
  sourceTitle?: string
  sourceUrl?: string
  sourceType?: string
  heading?: string
  postId?: string
  productId?: string
  timestampSeconds?: number
}

export interface AskContextPackage {
  selections: SelectionContext[]
  manualSources: AskContextEvidence[]
  memoryItems: AskContextEvidence[]
  recentSessions?: AskContextEvidence[]
}

export interface ResolvedAristotleContext {
  includeCurrentSource: boolean
  includeProjectContext: boolean
  includeMemory: boolean
  selections: SelectionContext[]
  manualSources: { id: string; insight: SavedInsight; pinned: true }[]
  memoryItems: ContextMemoryItem[]
  recentItems: ContextRecentItem[]
  disabledSourceIds: string[]
  pinnedSelectionIds: string[]
}

export const initialAristotleContext = (): AristotleContext => ({
  selections: [], includeCurrentSource: true, includeProjectContext: false,
  includeMemory: true, memoryItems: [], manualSources: [],
  recentItems: [], disabledSourceIds: [], pinnedSelectionIds: [],
})

const selectionKey = (item: SelectionContext) => JSON.stringify([
  item.sourceId, item.pageUrl ?? item.url, normalizeSelection(item.text),
  item.heading ?? '', item.postId ?? '', item.productId ?? '', item.timestampSeconds ?? '',
])

export function addContextSelection(state: AristotleContext, selection: SelectionContext, append: boolean): AristotleContext {
  if (!append) return { ...state, selections: [selection],disabledSourceIds:state.disabledSourceIds.filter(id=>id!==`selection:${selection.id}`) }
  const key = selectionKey(selection)
  if (state.selections.some(item => selectionKey(item) === key)) return state
  return { ...state, selections: [...state.selections, selection].slice(-4) }
}

export function pruneContextForPage(state: AristotleContext, pageUrl: string): AristotleContext {
  const selections = state.selections.filter(item => sameSelectionPage(item.pageUrl ?? item.url, pageUrl))
  return selections.length === state.selections.length ? state : { ...state, selections,
    pinnedSelectionIds:state.pinnedSelectionIds.filter(id=>selections.some(item=>item.id===id)),
    disabledSourceIds:state.disabledSourceIds.filter(id=>!id.startsWith('selection:')||selections.some(item=>`selection:${item.id}`===id)) }
}

export function addSavedContext(state: AristotleContext, id: string): AristotleContext {
  if (state.manualSources.some(item => item.id === id)) return state
  return { ...state, manualSources: [...state.manualSources,
    { kind: 'saved_insight' as const, id, pinned: true as const }].slice(-4) }
}

export function addMemoryContext(state: AristotleContext, hit: MemoryHit): AristotleContext {
  if (state.memoryItems.some(item => item.id === hit.id)) return state
  const sourceUrl = hit.sourceUrl?.slice(0, 2_000)
  const safeSourceUrl = sourceUrl && /^https?:\/\//i.test(sourceUrl) ? sourceUrl : undefined
  const item: ContextMemoryItem = {
    id: hit.id, title: hit.title.slice(0, 300), excerpt: hit.snippet.slice(0, 1_200),
    sourceType: hit.sourceType, sourceTitle: hit.sourceTitle?.slice(0, 300),
    sourceUrl: safeSourceUrl, projectId: hit.projectId,
    projectName: hit.projectName?.slice(0, 120), timestampSeconds: hit.timestampSeconds,
  }
  return { ...state, memoryItems: [...state.memoryItems, item].slice(-4) }
}

export function recentContextExcerpt(session:RecentSession):string {
  const text=session.reasoningSummary?.summary || session.analysisSnapshot?.summary || session.skillResultSummary?.summary ||
    [...(session.askThread?.messages||[])].reverse().find(message=>message.role==='assistant')?.content || ''
  return text.replace(/\s+/g,' ').trim().slice(0,800)
}
export function addRecentContext(state:AristotleContext,session:RecentSession):AristotleContext {
  if(state.recentItems.some(item=>item.id===session.id))return state
  const excerpt=recentContextExcerpt(session)
  if(!excerpt)return state
  const item:ContextRecentItem={id:session.id,title:session.title.slice(0,200),excerpt,
    sourceType:session.app,sourceUrl:session.url,sourceIdentity:session.sourceKey,addedAt:Date.now()}
  return {...state,recentItems:[...state.recentItems,item].slice(-4)}
}

export function toggleContextItem(state:AristotleContext,id:string):AristotleContext {
  const disabled=new Set(state.disabledSourceIds)
  if(disabled.has(id))disabled.delete(id);else disabled.add(id)
  return {...state,disabledSourceIds:[...disabled].slice(-20)}
}
export function toggleSelectionPin(state:AristotleContext,id:string):AristotleContext {
  const pins=new Set(state.pinnedSelectionIds)
  if(pins.has(id))pins.delete(id);else pins.add(id)
  return {...state,pinnedSelectionIds:[...pins].slice(-4)}
}

export function clearTemporaryContext(state: AristotleContext): AristotleContext {
  return state.selections.length || state.recentItems.length ?
    { ...state, selections:state.selections.filter(item=>state.pinnedSelectionIds.includes(item.id)),recentItems:[],
      disabledSourceIds:state.disabledSourceIds.filter(id=>!id.startsWith('recent:')&&
        (!id.startsWith('selection:')||state.pinnedSelectionIds.includes(id.slice('selection:'.length)))) } : state
}

export function resolveAristotleContext(state: AristotleContext, insights: SavedInsight[]): ResolvedAristotleContext {
  const byId = new Map(insights.map(item => [item.id, item]))
  return { includeCurrentSource: state.includeCurrentSource,
    includeProjectContext: state.includeProjectContext, includeMemory: state.includeMemory,
    selections: state.selections,
    manualSources: state.manualSources.flatMap(item => {
      const insight = byId.get(item.id)
      return insight ? [{ id: item.id, insight, pinned: true as const }] : []
    }), memoryItems: state.memoryItems, recentItems:state.recentItems,
    disabledSourceIds:state.disabledSourceIds,pinnedSelectionIds:state.pinnedSelectionIds }
}

export function reasoningSources(context:ResolvedAristotleContext,
  current?:{title:string;type:string;ready:boolean},project?:{id:string;name:string}):ReasoningSource[] {
  const enabled=(id:string)=>!context.disabledSourceIds.includes(id)
  const now=Date.now()
  return [
    ...(current?[{id:'current',kind:'current_source' as const,title:current.title,content:'Retrieved relevant current-source excerpts',
      sourceType:current.type,enabled:context.includeCurrentSource&&current.ready,addedAt:now}]:[]),
    ...context.selections.map(item=>({id:`selection:${item.id}`,kind:'selection' as const,title:item.sourceTitle,
      content:item.text,sourceType:item.sourceType,sourceUrl:item.url,sourceIdentity:item.sourceId,
      enabled:enabled(`selection:${item.id}`),pinned:context.pinnedSelectionIds.includes(item.id),addedAt:item.capturedAt,
      reference:{heading:item.heading,postId:item.postId,productId:item.productId,timestampSeconds:item.timestampSeconds}})),
    ...context.manualSources.map(({id,insight})=>({id:`saved:${id}`,kind:'saved_insight' as const,title:insight.title,
      content:insight.content.slice(0,1200),sourceType:insight.source.type,sourceUrl:insight.source.url,
      sourceIdentity:insight.source.videoId||insight.source.productId||insight.source.url,
      enabled:enabled(`saved:${id}`),pinned:true,addedAt:insight.createdAt})),
    ...context.memoryItems.map(item=>({id:`memory:${item.id}`,kind:'memory' as const,title:item.title,
      content:item.excerpt,sourceType:item.sourceType,sourceUrl:item.sourceUrl,
      enabled:context.includeMemory&&enabled(`memory:${item.id}`),addedAt:now,
      reference:{timestampSeconds:item.timestampSeconds}})),
    ...context.recentItems.map(item=>({id:`recent:${item.id}`,kind:'recent_session' as const,title:item.title,
      content:item.excerpt,sourceType:item.sourceType,sourceUrl:item.sourceUrl,sourceIdentity:item.sourceIdentity,
      enabled:enabled(`recent:${item.id}`),addedAt:item.addedAt})),
    ...(project?[{id:`project:${project.id}`,kind:'project' as const,title:project.name,
      content:'Explicitly enabled Project context',enabled:context.includeProjectContext,addedAt:now}]:[]),
  ]
}

export function contextCount(context: ResolvedAristotleContext, sourceReady: boolean, projectId?: string): number {
  return Number(context.includeCurrentSource && sourceReady) + context.selections.filter(item=>!context.disabledSourceIds.includes(`selection:${item.id}`)).length +
    Number(context.includeProjectContext && Boolean(projectId)) + context.manualSources.length +
    (context.includeMemory ? context.memoryItems.filter(item=>!context.disabledSourceIds.includes(`memory:${item.id}`)).length : 0) +
    context.recentItems.filter(item=>!context.disabledSourceIds.includes(`recent:${item.id}`)).length -
    context.manualSources.filter(item=>context.disabledSourceIds.includes(`saved:${item.id}`)).length
}

const sourceEvidence = (source: SavedSource) => ({
  sourceTitle: source.title, sourceUrl: source.url, sourceType: source.type,
  ...(source.heading ? { heading: source.heading } : {}),
  ...(source.postId ? { postId: source.postId } : {}),
  ...(source.productId ? { productId: source.productId } : {}),
})

export function askContextPackage(context: ResolvedAristotleContext): AskContextPackage {
  return {
    selections: context.selections.filter(item=>!context.disabledSourceIds.includes(`selection:${item.id}`)).slice(0, 4).map(item => ({ ...item, text: item.text.slice(0, 4_000),
      ...(item.surroundingText ? { surroundingText: item.surroundingText.slice(0, 800) } : {}) })),
    manualSources: context.manualSources.filter(item=>!context.disabledSourceIds.includes(`saved:${item.id}`)).slice(0, 4).map(({ insight }) => ({
      id: insight.id, title: insight.title.slice(0, 300), excerpt: insight.content.slice(0, 1_200),
      ...sourceEvidence(insight.source),
      ...(insight.timestamp ? { timestampSeconds: insight.timestamp.seconds } : {}),
    })),
    memoryItems: (context.includeMemory ? context.memoryItems.filter(item=>!context.disabledSourceIds.includes(`memory:${item.id}`)) : []).slice(0, 4).map(item => ({
      id: item.id, title: item.title, excerpt: item.excerpt,
      sourceTitle: item.sourceTitle, sourceUrl: item.sourceUrl, sourceType: item.sourceType,
      timestampSeconds: item.timestampSeconds,
    })),
    recentSessions:context.recentItems.filter(item=>!context.disabledSourceIds.includes(`recent:${item.id}`)).slice(0,4).map(item=>({
      id:item.id,title:item.title,excerpt:item.excerpt,sourceTitle:item.title,
      sourceUrl:item.sourceUrl,sourceType:item.sourceType,
    })),
  }
}

export function contextIdentity(context: ResolvedAristotleContext): string {
  return JSON.stringify([context.includeCurrentSource, context.includeProjectContext, context.includeMemory,
    context.selections.map(item => [item.id, item.surroundingText ?? '']),
    context.manualSources.map(item => [item.id, item.insight.updatedAt ?? item.insight.createdAt]),
    context.memoryItems.map(item => item.id),context.recentItems.map(item=>item.id),context.disabledSourceIds])
}
