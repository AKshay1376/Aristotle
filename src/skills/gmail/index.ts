import type { AristotleSkill, SkillContext } from '../types'

export type EmailClassification = { sender: string; subject: string; intent: string; category: string;
  requiresReply?: boolean; actionRequired?: boolean }
export const GMAIL_CLASSIFICATION_PRESET = ['Account','Transaction','Newsletter','Promotional','Survey',
  'Banking','Leisure','Work','Social','Personal'] as const
const list = ['gmail.inbox','gmail.search'] as const
const thread = ['gmail.thread'] as const
const available = (c: SkillContext) => c.sourceReady
const documentPreview = (c: SkillContext) => c.detectedApp.pageType === 'gmail.thread' ?
  'Only the visible Gmail thread' : 'Only visible Gmail rows (up to 30)'
const ask = (prompt: string) => () => ({ kind:'ask' as const, prompt, appDocument:true })

export const gmailSkills: AristotleSkill[] = [
  {id:'gmail.summarize-visible',app:'gmail',pageTypes:list,title:'Summarize visible emails',keywords:['inbox','summary'],priority:10,
    requiresAI:true,requiresSource:true,availability:available,preview:documentPreview,
    execute:ask('Summarize only the visible email rows provided. Distinguish unread items only if visibly marked. Do not infer hidden mailbox contents.')},
  {id:'gmail.needs-reply',app:'gmail',pageTypes:list,title:'Find emails needing replies',keywords:['inbox','reply'],priority:9,
    requiresAI:true,requiresSource:true,availability:available,preview:documentPreview,
    execute:ask('Which visible emails appear to need a reply? List sender, subject, and reason. If row previews are insufficient, say so.')},
  {id:'gmail.actions',app:'gmail',pageTypes:list,title:'Extract visible action items',keywords:['inbox','tasks'],priority:8,
    requiresAI:true,requiresSource:true,availability:available,preview:documentPreview,
    execute:ask('Extract action items supported by the visible email rows. Do not infer content beyond visible previews.')},
  {id:'gmail.classify',app:'gmail',pageTypes:list,title:'Classify visible emails',keywords:['inbox','categories'],priority:7,
    requiresAI:true,requiresSource:true,availability:available,preview:documentPreview,
    execute:ask(`Classify at most 10 visible emails. In the answer field return ONLY a JSON array; each object must contain sender, subject, intent, category, requiresReply (boolean), actionRequired (boolean). Use a category from ${GMAIL_CLASSIFICATION_PRESET.join(', ')} or another concise category when needed. Use only visible evidence. Return [] if evidence is insufficient.`)},
  {id:'gmail.summarize-thread',app:'gmail',pageTypes:thread,title:'Summarize thread',keywords:['email','summary'],priority:10,
    requiresAI:true,requiresSource:true,availability:available,preview:documentPreview,
    execute:ask('Summarize the visible Gmail thread, attributing requests to senders. Note if any message is collapsed or unavailable.')},
  {id:'gmail.sender-intent',app:'gmail',pageTypes:thread,title:'Sender intent',keywords:['wants','request'],priority:9,
    requiresAI:true,requiresSource:true,availability:available,preview:documentPreview,
    execute:ask('What does the sender want in this visible thread? Quote no hidden messages and distinguish facts from interpretation.')},
  {id:'gmail.thread-actions',app:'gmail',pageTypes:thread,title:'Extract action items',keywords:['tasks','todo'],priority:8,
    requiresAI:true,requiresSource:true,availability:available,preview:documentPreview,
    execute:ask('Extract explicit action items from this visible Gmail thread, with owner and deadline only if stated.')},
  {id:'gmail.draft-reply',app:'gmail',pageTypes:thread,title:'Draft reply',keywords:['compose','respond'],priority:7,
    requiresAI:true,requiresSource:true,availability:available,preview:documentPreview,
    execute:c=>({kind:'ask',appDocument:true,prompt:`Draft a reply to this visible Gmail thread for review inside Aristotle only. Never send or modify Gmail. ${c.userInstruction ? `User instruction: ${c.userInstruction.slice(0,500)}` : 'Use a concise professional tone.'}`})},
]
