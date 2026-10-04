import { useState } from 'react'
import type { MultiSourceAnswer, MultiSourceFinding } from '../multiSource/types'
import type { KnowledgeVisualization, SourceReference } from '../knowledge/types'
import { explanationFromGroups } from '../knowledge/adapters'
import { formatTimestamp } from '../ai/chunking'
import KnowledgeExplanation from './KnowledgeExplanation'

const heading:Record<MultiSourceFinding['status'],string>={
  agreement:'Agreements',partial_agreement:'Partial agreements',disagreement:'Disagreements',unknown:'Insufficient evidence',
}
const modeTitle:Record<MultiSourceAnswer['mode'],string>={
  synthesize:'Synthesis',compare:'Source comparison',agreements:'Agreements',disagreements:'Disagreements',
  patterns:'Patterns',action_plan:'Action plan',
}
const referenced=(answer:MultiSourceAnswer,ids:string[])=>ids.flatMap(id=>{
  const source=answer.sources.find(item=>item.id===id)
  return source?[source]:[]
})
export function multiSourceVisualization(key:string,answer:MultiSourceAnswer):KnowledgeVisualization {
  const groups=Object.fromEntries(Object.entries(heading).map(([status,label])=>[
    label,answer.findings.filter(item=>item.status===status).map(item=>({heading:item.claim,body:item.explanation})),
  ]))
  const data=explanationFromGroups(key,modeTitle[answer.mode],answer.summary,groups)
  const cited=answer.sources.filter(item=>answer.coverage.usedSourceIds.includes(item.id)).slice(0,4)
  const refs:SourceReference[]=cited.map(item=>({id:`source:${item.id}`,kind:'source',label:item.title}))
  data.references.push(...refs)
  data.nodes=data.nodes.map((node,index)=>{
    if(index===0)return node
    const finding=answer.findings.find(item=>item.claim===node.label)
    const source=finding?.sourceIds.find(id=>cited.some(item=>item.id===id))
    const names=referenced(answer,finding?.sourceIds||[]).map(item=>item.title).join(', ')
    return {...node,...(source?{referenceId:`source:${source}`}:{ }),
      ...(names?{description:`${node.description||''} Sources: ${names}`.trim().slice(0,2000)}:{})}
  })
  if(cited.length>1){
    data.columns=cited.map(item=>item.title)
    data.rows=answer.findings.slice(0,8).map(item=>({label:item.claim.slice(0,100),
      values:cited.map(source=>item.sourceIds.includes(source.id)?'Cited':'Not cited'),
      referenceIds:cited.map(source=>`source:${source.id}`)}))
  }
  return data
}

export default function MultiSourceAnswerView({answer,messageId,onApply}:{answer:MultiSourceAnswer;messageId:string;onApply?:()=>void}) {
  const [openError,setOpenError]=useState('')
  const data=multiSourceVisualization(messageId,answer)
  const canApply=answer.sources.some(item=>answer.coverage.usedSourceIds.includes(item.id)&&item.url)
  const used=referenced(answer,answer.coverage.usedSourceIds)
  const open=(id:string)=>{
    const source=answer.sources.find(item=>`source:${item.id}`===id)
    if(!source?.url)return
    try {const url=new URL(source.url);if(!['http:','https:'].includes(url.protocol))return
      if(source.timestampSeconds!==undefined&&/(^|\.)youtube\.com$|(^|\.)youtu\.be$/.test(url.hostname))
        url.searchParams.set('t',String(Math.floor(source.timestampSeconds)))
      void chrome.tabs.create({url:url.href}).catch(()=>setOpenError('Could not open this source.'))
    }catch{setOpenError('This source link is unavailable.')}
  }
  return <div className="space-y-2" aria-label="Multi-source answer">
    <p className="ui-kicker text-indigo-200">{modeTitle[answer.mode]}</p>
    <KnowledgeExplanation data={data} onReference={ref=>open(ref.id)}
      canOpenReference={ref=>Boolean(answer.sources.find(item=>`source:${item.id}`===ref.id)?.url)}>
      <p className="text-[12px] leading-relaxed">{answer.summary}</p>
      {Object.entries(heading).map(([status,label])=>{
        const items=answer.findings.filter(item=>item.status===status)
        return items.length?<section key={status} className="mt-3 space-y-2" aria-label={label}>
          <h3 className="ui-kicker text-slate-400">{label}</h3>
          {items.map((item,index)=><div key={`${status}:${index}`} className="border-l border-[var(--at-border)] pl-2.5">
            <strong className="block text-[11px] font-medium text-slate-100">{item.claim}</strong>
            <p className="mt-0.5 text-[11px] leading-[1.55] text-slate-400">{item.explanation}</p>
            <div className="mt-1 flex flex-wrap gap-1">{referenced(answer,item.sourceIds).map(source=>source.url?
              <button key={source.id} type="button" onClick={()=>open(`source:${source.id}`)}
                aria-label={`Open ${source.title}${source.timestampSeconds!==undefined?` at ${formatTimestamp(source.timestampSeconds)}`:''}`}
                className="reference-pill px-1.5 py-0.5 text-[10px]">{source.title}{source.timestampSeconds!==undefined?` · ${formatTimestamp(source.timestampSeconds)}`:''}</button>:
              <span key={source.id} className="reference-pill px-1.5 py-0.5 text-[10px]">{source.title}</span>)}</div>
          </div>)}</section>:null
      })}
      {used.length>0&&<section className="mt-3 border-t border-[var(--at-border)] pt-2" aria-label="Evidence used">
        <h3 className="ui-kicker text-slate-400">Evidence · {used.length}</h3>
        <ul className="mt-1 space-y-0.5 text-[10px] text-slate-400">{used.map(source=><li key={source.id} className="break-words">
          {source.kind.replaceAll('_',' ')} · {source.title}</li>)}</ul>
      </section>}
      {answer.openQuestions.length>0&&<section className="mt-3" aria-label="Open questions"><h3 className="ui-kicker text-slate-400">Open questions</h3>
        <ul className="mt-1 list-disc space-y-1 pl-4 text-[11px] text-slate-300">{answer.openQuestions.map((item,index)=><li key={index}>{item}</li>)}</ul></section>}
      {answer.actions.length>0&&<section className="mt-3" aria-label="Actions"><h3 className="ui-kicker text-slate-400">Actions</h3>
        <ul className="mt-1 list-disc space-y-1 pl-4 text-[11px] text-slate-300">{answer.actions.map((item,index)=><li key={index}>{item}</li>)}</ul></section>}
    </KnowledgeExplanation>
    <p className="text-[10px] text-slate-400">Used {answer.coverage.used} of {answer.coverage.selected} selected sources.
      {answer.coverage.unavailableSourceIds.length>0?` ${answer.coverage.unavailableSourceIds.length} unavailable.`:''}
      {answer.coverage.excludedSourceIds.length>0?` ${answer.coverage.excludedSourceIds.length} not cited or omitted by the context budget.`:''}</p>
    {openError&&<p role="alert" className="text-[10px] text-amber-200">{openError}</p>}
    {onApply&&canApply&&<button type="button" onClick={onApply} className="text-[10px] font-medium text-indigo-200">Apply synthesis to Project</button>}
    {onApply&&!canApply&&<p className="text-[10px] text-slate-500">Apply needs a linked source.</p>}
  </div>
}
