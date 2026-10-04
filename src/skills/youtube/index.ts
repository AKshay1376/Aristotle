import type { AristotleSkill } from '../types'
const pageTypes = ['youtube.video'] as const
const ready = (c: Parameters<AristotleSkill['availability']>[0]) => c.sourceReady
export const youtubeSkills: AristotleSkill[] = [
  {id:'youtube.understand',app:'youtube',pageTypes,title:'Understand video',keywords:['summary','summarize'],priority:10,
    requiresAI:true,requiresSource:true,availability:ready,preview:()=> 'Current video transcript',execute:()=>({kind:'understand'})},
  {id:'youtube.timeline',app:'youtube',pageTypes,title:'Timeline',keywords:['moments','timestamps'],priority:9,
    availability:c=>c.hasAnalysis,preview:()=> 'Existing video analysis',execute:()=>({kind:'visual_mode',mode:'timeline'})},
  {id:'youtube.key-ideas',app:'youtube',pageTypes,title:'Key ideas',keywords:['concepts'],priority:8,
    availability:c=>c.hasAnalysis,preview:()=> 'Existing video analysis',execute:()=>({kind:'visual_mode',mode:'cards'})},
  {id:'youtube.framework',app:'youtube',pageTypes,title:'Framework',keywords:['structure','flow'],priority:8,
    availability:c=>c.hasAnalysis,preview:()=> 'Existing video analysis',execute:()=>({kind:'visual_mode',mode:'framework'})},
  {id:'youtube.ask',app:'youtube',pageTypes,title:'Ask video',keywords:['question'],priority:7,
    availability:ready,preview:()=> 'Current video transcript',execute:()=>({kind:'ask_focus'})},
  {id:'youtube.visualize',app:'youtube',pageTypes,title:'Visualize video',keywords:['diagram'],priority:6,
    availability:c=>c.hasAnalysis,preview:()=> 'Existing video analysis',execute:()=>({kind:'visualize'})},
]
