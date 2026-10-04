import { reasoningModes, type MultiSourceAnswer, type MultiSourceFinding, type MultiSourceReference, type ReasoningMode } from './types'

const record=(value:unknown):value is Record<string,unknown>=>Boolean(value&&typeof value==='object'&&!Array.isArray(value))
const text=(value:unknown,max:number):value is string=>typeof value==='string'&&Boolean(value.trim())&&value.length<=max
const stringList=(value:unknown,maxItems:number,maxChars:number):string[]|undefined=>
  Array.isArray(value)&&value.length<=maxItems&&value.every(item=>text(item,maxChars))?value.map(item=>item.trim()):undefined
export const isReasoningMode=(value:unknown):value is ReasoningMode=>reasoningModes.includes(value as ReasoningMode)

export function validateProviderSynthesis(value:unknown,allowedIds:readonly string[]):
  Pick<MultiSourceAnswer,'summary'|'findings'|'openQuestions'|'actions'>|undefined {
  if(!record(value)||!text(value.summary,2500)||!Array.isArray(value.findings)||
    value.findings.length>12)return
  const allowed=new Set(allowedIds)
  const findings:MultiSourceFinding[]=[]
  for(const item of value.findings){
    if(!record(item)||!['agreement','partial_agreement','disagreement','unknown'].includes(String(item.status))||
      !text(item.claim,300)||!text(item.explanation,900)||!Array.isArray(item.sourceIds)||
      item.sourceIds.length<1||item.sourceIds.length>6||item.sourceIds.some(id=>typeof id!=='string'||!allowed.has(id))||
      (item.status!=='unknown'&&new Set(item.sourceIds).size<2))return
    findings.push({status:item.status as MultiSourceFinding['status'],claim:item.claim.trim(),
      explanation:item.explanation.trim(),sourceIds:[...new Set(item.sourceIds as string[])]})
  }
  if(!findings.length)return
  const openQuestions=stringList(value.openQuestions,8,300),actions=stringList(value.actions,8,300)
  if(!openQuestions||!actions)return
  return {summary:value.summary.trim(),findings,openQuestions,actions}
}

export function validateMultiSourceAnswer(value:unknown):MultiSourceAnswer|undefined {
  if(!record(value)||!isReasoningMode(value.mode)||!text(value.summary,2500)||
    !Array.isArray(value.sources)||value.sources.length>20||!record(value.coverage))return
  const sources:MultiSourceReference[]=[]
  for(const item of value.sources){
    if(!record(item)||!text(item.id,200)||!text(item.title,300)||!text(item.kind,40))return
    if(item.url!==undefined){try {const url=new URL(item.url as string);if(!['http:','https:'].includes(url.protocol))return}catch{return}}
    if(item.timestampSeconds!==undefined&&(typeof item.timestampSeconds!=='number'||!Number.isFinite(item.timestampSeconds)||item.timestampSeconds<0))return
    sources.push({id:item.id,title:item.title,kind:item.kind,
      ...(item.url?{url:item.url as string}:{}),
      ...(item.timestampSeconds!==undefined?{timestampSeconds:item.timestampSeconds as number}:{})})
  }
  const provider=validateProviderSynthesis(value,sources.map(item=>item.id))
  const coverage=value.coverage
  const usedSourceIds=stringList(coverage.usedSourceIds,20,200),excludedSourceIds=stringList(coverage.excludedSourceIds,20,200),
    unavailableSourceIds=stringList(coverage.unavailableSourceIds,20,200)
  const citedIds=new Set(provider?.findings.flatMap(finding=>finding.sourceIds)||[])
  if(!provider||!usedSourceIds||!excludedSourceIds||!unavailableSourceIds||
    typeof coverage.selected!=='number'||!Number.isInteger(coverage.selected)||coverage.selected<2||coverage.selected>20||
    typeof coverage.used!=='number'||coverage.used!==usedSourceIds.length||coverage.used>coverage.selected||
    new Set(sources.map(source=>source.id)).size!==sources.length||
    [usedSourceIds,excludedSourceIds,unavailableSourceIds].some(ids=>new Set(ids).size!==ids.length)||
    usedSourceIds.some(id=>!sources.some(source=>source.id===id)||!citedIds.has(id))||
    provider.findings.some(finding=>finding.sourceIds.some(id=>!usedSourceIds.includes(id)))||
    excludedSourceIds.some(id=>!sources.some(source=>source.id===id)||usedSourceIds.includes(id)||unavailableSourceIds.includes(id))||
    unavailableSourceIds.some(id=>usedSourceIds.includes(id))||
    coverage.selected!==sources.length+unavailableSourceIds.filter(id=>!sources.some(source=>source.id===id)).length)return
  return {mode:value.mode,summary:provider.summary,findings:provider.findings,
    openQuestions:provider.openQuestions,actions:provider.actions,sources,
    coverage:{selected:coverage.selected,used:coverage.used,usedSourceIds,excludedSourceIds,unavailableSourceIds}}
}
