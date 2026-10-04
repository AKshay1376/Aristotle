import type { AristotleSkill } from '../types'
const pageTypes = ['product.detail'] as const
const ready = (c: Parameters<AristotleSkill['availability']>[0]) => c.productReady
export const productSkills: AristotleSkill[] = [
  {id:'product.analyze',app:'product',pageTypes,title:'Analyze product',keywords:['understand','summary'],priority:10,
    requiresAI:true,requiresSource:true,availability:ready,preview:()=> 'Current product details',execute:()=>({kind:'understand'})},
  {id:'product.compare',app:'product',pageTypes,title:'Compare',keywords:['price','stores'],priority:9,
    requiresSource:true,availability:ready,preview:()=> 'Current product identity and offers',execute:()=>({kind:'compare'})},
  {id:'product.alternatives',app:'product',pageTypes,title:'Alternatives',keywords:['similar'],priority:8,
    requiresSource:true,availability:ready,preview:()=> 'Current product details',execute:()=>({kind:'alternatives'})},
  {id:'product.track',app:'product',pageTypes,title:'Track price',keywords:['alert','history'],priority:7,
    requiresSource:true,availability:c=>ready(c)&&c.trackReady,preview:()=> 'Current product price',execute:()=>({kind:'track'})},
  {id:'product.ask',app:'product',pageTypes,title:'Ask about product',keywords:['question'],priority:6,
    availability:ready,preview:()=> 'Current product details',execute:()=>({kind:'ask_focus'})},
]
