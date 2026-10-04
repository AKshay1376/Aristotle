import type { ChatMessage } from '../ask/types'
import type { VideoAnalysisState } from '../ai/types'
import type { ArticleAnalysisState } from '../article/types'
import type { XAnalysisState } from '../x/types'
import type { ProductAnalysisState } from '../shopping/types'
import type { AristotleContext } from '../context/model'
import type { ExplanationMode } from '../knowledge/types'
import type { RecentCapture, StoredAnalysisSnapshot } from './model'

type Item={title?:string;name?:string;claim?:string;action?:string;explanation?:string;context?:string;reason?:string;timestamp?:number}
const group=(items:Item[])=>items.slice(0,8).map(item=>({heading:item.title||item.name||item.claim||item.action||'',
  body:item.explanation||item.context||item.reason,timestamp:item.timestamp})).filter(item=>item.heading)

export function analysisSnapshot(sourceApp:string,video:VideoAnalysisState,article:ArticleAnalysisState,
  x:XAnalysisState,product:ProductAnalysisState,title:string):StoredAnalysisSnapshot|undefined {
  if(sourceApp==='youtube' && video.status==='ready')return {kind:'youtube',title,summary:video.analysis.tldr,groups:{
    'Key ideas':group(video.analysis.keyIdeas),Frameworks:group(video.analysis.frameworks),
    Claims:group(video.analysis.claims),'Action items':group(video.analysis.actionItems),Highlights:group(video.analysis.highlights)}}
  if(sourceApp==='article' && article.status==='ready')return {kind:'article',title,summary:article.analysis.tldr,groups:{
    'Key ideas':group(article.analysis.keyIdeas),Frameworks:group(article.analysis.frameworks),
    Arguments:group(article.analysis.arguments.map(item=>({title:item.claim,explanation:item.reasoning}))),
    'Action items':group(article.analysis.actionItems)}}
  if(sourceApp==='x' && x.status==='ready')return {kind:'x',title,summary:x.analysis.tldr,groups:{
    'Key ideas':group(x.analysis.keyIdeas),Frameworks:group(x.analysis.frameworks),
    Claims:group(x.analysis.claims),'Action items':group(x.analysis.actionItems)}}
  if(sourceApp==='product' && product.status==='ready')return {kind:'product',title,summary:product.analysis.overview,groups:{
    Strengths:group(product.analysis.strengths),Considerations:group(product.analysis.considerations),
    'Value notes':group(product.analysis.valueNotes)}}
}

export function recentCapture(base:Pick<RecentCapture,'sourceKey'|'app'|'pageType'|'title'|'url'|'domain'|'sourceIdentity'|'sensitive'>,
  input:{messages:ChatMessage[];context:AristotleContext;project?:{id:string;name:string};
    analysis?:StoredAnalysisSnapshot;visualMode?:ExplanationMode;skillId?:string;titleOverride?:string}):RecentCapture {
  const lastAnswer=[...input.messages].reverse().find(message=>message.role==='assistant')
  return {...base,title:input.titleOverride||base.title,
    activeProjectId:input.project?.id,projectName:input.project?.name,
    askThread:input.messages.length?{messages:input.messages,questionCount:input.messages.filter(m=>m.role==='user').length}:undefined,
    contextSummary:{includeCurrentSource:input.context.includeCurrentSource,
      includeProjectContext:input.context.includeProjectContext,includeMemory:input.context.includeMemory,
      savedInsightIds:input.context.manualSources.map(item=>item.id),
      recentSessionIds:input.context.recentItems.map(item=>item.id),
      memoryItems:input.context.memoryItems.map(item=>({id:item.id,title:item.title,excerpt:item.excerpt,sourceType:item.sourceType})),
      selectionCount:input.context.selections.length},
    analysisSnapshot:input.analysis,visualMode:input.visualMode,
    skillResultSummary:input.skillId && lastAnswer ? {skillId:input.skillId,title:input.skillId.split('.').at(-1)||'Skill result',
      summary:lastAnswer.content}:undefined,
    reasoningSummary:lastAnswer?.multiSource?{mode:lastAnswer.multiSource.mode,summary:lastAnswer.multiSource.summary,
      sourceTitles:lastAnswer.multiSource.sources.filter(item=>lastAnswer.multiSource!.coverage.usedSourceIds.includes(item.id))
        .map(item=>item.title).slice(0,8)}:undefined}
}
