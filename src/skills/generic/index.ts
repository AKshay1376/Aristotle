import type { AristotleSkill } from '../types'
const pages = ['generic.page','generic.article','youtube.video','gmail.inbox','gmail.search','gmail.thread',
  'github.repository','github.file','github.issue','github.pull_request','product.detail'] as const
const source = (c: Parameters<AristotleSkill['availability']>[0]) => c.sourceReady
export const genericSkills: AristotleSkill[] = [
  { id:'generic.understand',app:'generic',pageTypes:pages,title:'Understand page',keywords:['summarize','analyze'],priority:1,
    requiresAI:true,requiresSource:true,availability:source,preview:()=> 'Current page',execute:()=>({kind:'understand'}) },
  { id:'generic.ask',app:'generic',pageTypes:pages,title:'Ask Aristotle',keywords:['question'],priority:0,
    availability:()=>true,preview:()=> 'Composer and enabled Context',execute:()=>({kind:'ask_focus'}) },
  { id:'generic.visualize',app:'generic',pageTypes:pages,title:'Visualize',keywords:['diagram','infographic'],priority:0,
    availability:c=>c.hasAnalysis,preview:()=> 'Existing analysis',execute:()=>({kind:'visualize'}) },
  { id:'generic.save',app:'generic',pageTypes:pages,title:'Save insight',keywords:['bookmark'],priority:0,
    requiresSource:true,availability:source,preview:()=> 'Current source',execute:()=>({kind:'save'}) },
  { id:'generic.apply',app:'generic',pageTypes:pages,title:'Apply to Project',keywords:['project','context'],priority:0,
    requiresSource:true,availability:source,preview:()=> 'Current source and chosen Project',execute:()=>({kind:'apply'}) },
  { id:'generic.add-selection',app:'generic',pageTypes:pages,title:'Add selection to Context',keywords:['highlight','context'],priority:0,
    requiresSelection:true,availability:c=>c.hasSelection,preview:()=> 'Selected text',execute:()=>({kind:'add_selection'}) },
]
