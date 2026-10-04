import { availableSkills } from '../skills/registry'
import type { SkillContext } from '../skills/types'
import type { ReasoningMode } from '../multiSource/types'

export type CommandGroup = 'Skills' | 'Recents' | 'Current source' | 'Context' | 'Projects' | 'Memory' | 'Navigation' | 'Appearance' | 'Window'
export type CommandSubmenu = 'projects' | 'themes' | 'glass'
export type SourceKind = 'youtube' | 'article' | 'x' | 'product' | 'web' | 'unsupported'

export interface CommandState {
  sourceKind: SourceKind
  sourceReady: boolean
  hasSelection: boolean
  hasTemporaryContext: boolean
  hasProject: boolean
  projectCount: number
  hasAnalysis: boolean
  hasTimeline: boolean
  hasFramework: boolean
  hasClaims: boolean
  productReady: boolean
  contextCount: number
  workspaceMode?: 'compact' | 'expanded'
  skillContext?: SkillContext
  recents?: {id:string;title:string;app:string}[]
}

export interface CommandActions {
  understand(): void
  ask(): void
  askSelection(): void
  explainSelection(): void
  saveSelection(): void
  applySelection(): void
  addSelection(): void
  visualize(): void
  visualMode(mode: 'timeline' | 'framework' | 'cards'): void
  showClaims(): void
  save(): void
  openContext(): void
  clearTemporary(): void
  toggleSource(): void
  toggleProject(): void
  apply(): void
  openMemorySearch(): void
  navigate(view: 'current' | 'recents' | 'saved' | 'projects' | 'memory'): void
  settings(): void
  compare(): void
  alternatives(): void
  track(): void
  minimize(): void
  expand(): void
  close(): void
  runSkill?(id: string): void
  restoreRecent?(id:string):void
  reason?(mode:ReasoningMode):void
}

export interface AristotleCommand {
  id: string
  title: string
  description?: string
  keywords: readonly string[]
  group: CommandGroup
  available(state: CommandState): boolean
  execute(actions: CommandActions): void | CommandSubmenu
}

const always = () => true
const source = (state: CommandState) => state.sourceReady
const selected = (state: CommandState) => state.hasSelection
const project = (state: CommandState) => state.hasProject
const product = (state: CommandState) => state.sourceKind === 'product' && state.productReady
const menu = (value: CommandSubmenu) => () => value

// Only extension-owned entries can execute. Page text never enters this registry.
export const COMMANDS: readonly AristotleCommand[] = [
  { id: 'understand', title: 'Understand current page', description: 'Analyze the active source', keywords: ['sum','summarize','analyze','video','article','post'], group: 'Current source', available: source, execute: a => a.understand() },
  { id: 'ask', title: 'Ask Aristotle', description: 'Focus the existing Ask composer', keywords: ['question','chat','prompt'], group: 'Current source', available: always, execute: a => a.ask() },
  { id: 'visualize', title: 'Visualize current source', description: 'Open the existing visual explanation', keywords: ['vis','diagram','infographic'], group: 'Current source', available: s => s.hasAnalysis, execute: a => a.visualize() },
  { id: 'timeline', title: 'Show Timeline', keywords: ['timestamps','moments','video'], group: 'Current source', available: s => s.sourceKind === 'youtube' && s.hasTimeline, execute: a => a.visualMode('timeline') },
  { id: 'framework', title: 'Show Framework', keywords: ['model','diagram','article'], group: 'Current source', available: s => s.sourceKind === 'article' && s.hasFramework, execute: a => a.visualMode('framework') },
  { id: 'claims', title: 'Show claims', keywords: ['x','post','thread','statements'], group: 'Current source', available: s => s.sourceKind === 'x' && s.hasClaims, execute: a => a.showClaims() },
  { id: 'save', title: 'Save current insight', keywords: ['bookmark','capture'], group: 'Current source', available: source, execute: a => a.save() },
  { id: 'compare', title: 'Compare product', keywords: ['shopping','prices'], group: 'Current source', available: product, execute: a => a.compare() },
  { id: 'alternatives', title: 'Find alternatives', keywords: ['shopping','similar'], group: 'Current source', available: product, execute: a => a.alternatives() },
  { id: 'track', title: 'Track price', keywords: ['shopping','alert'], group: 'Current source', available: product, execute: a => a.track() },
  { id: 'open-context', title: 'Open Context Tray', keywords: ['context','using','sources'], group: 'Context', available: always, execute: a => a.openContext() },
  { id:'synthesize-context',title:'Synthesize Context',keywords:['combine','sources','themes'],group:'Context',
    available:s=>s.contextCount>=2,execute:a=>a.reason?.('synthesize') },
  { id:'compare-sources',title:'Compare Sources',keywords:['comparison','sources'],group:'Context',
    available:s=>s.contextCount>=2,execute:a=>a.reason?.('compare') },
  { id:'find-agreements',title:'Find Agreements',keywords:['agree','consensus'],group:'Context',
    available:s=>s.contextCount>=2,execute:a=>a.reason?.('agreements') },
  { id:'find-disagreements',title:'Find Disagreements',keywords:['conflict','differ'],group:'Context',
    available:s=>s.contextCount>=2,execute:a=>a.reason?.('disagreements') },
  { id:'find-patterns',title:'Find Patterns',keywords:['repeat','themes'],group:'Context',
    available:s=>s.contextCount>=2,execute:a=>a.reason?.('patterns') },
  { id:'create-action-plan',title:'Create Action Plan',keywords:['steps','apply','synthesis'],group:'Context',
    available:s=>s.contextCount>=2,execute:a=>a.reason?.('action_plan') },
  { id: 'add-selection', title: 'Add selection to Context', keywords: ['highlight','passage','context'], group: 'Context', available: selected, execute: a => a.addSelection() },
  { id: 'clear-temporary', title: 'Clear temporary context', keywords: ['remove','selection','context'], group: 'Context', available: s => s.hasTemporaryContext, execute: a => a.clearTemporary() },
  { id: 'toggle-source', title: 'Toggle Current Source context', keywords: ['page','context','include'], group: 'Context', available: source, execute: a => a.toggleSource() },
  { id: 'ask-selection', title: 'Ask about selected text', keywords: ['highlight','passage','question'], group: 'Context', available: selected, execute: a => a.askSelection() },
  { id: 'explain-selection', title: 'Explain selection', keywords: ['highlight','simplify'], group: 'Context', available: selected, execute: a => a.explainSelection() },
  { id: 'save-selection', title: 'Save selection', keywords: ['highlight','capture'], group: 'Context', available: selected, execute: a => a.saveSelection() },
  { id: 'apply-selection', title: 'Apply selection', keywords: ['highlight','project'], group: 'Context', available: selected, execute: a => a.applySelection() },
  { id: 'switch-project', title: 'Switch Project', keywords: ['proj','active','choose'], group: 'Projects', available: always, execute: menu('projects') },
  { id: 'apply-project', title: 'Apply to active Project', keywords: ['proj','use','apply'], group: 'Projects', available: source, execute: a => a.apply() },
  { id: 'toggle-project', title: 'Toggle Project Context', keywords: ['proj','include','context'], group: 'Projects', available: project, execute: a => a.toggleProject() },
  { id: 'search-memory', title: 'Search Memory', keywords: ['mem','knowledge','find'], group: 'Memory', available: always, execute: a => a.openMemorySearch() },
  { id: 'current', title: 'Current', keywords: ['home','source'], group: 'Navigation', available: always, execute: a => a.navigate('current') },
  { id: 'recents', title: 'Open Recents', keywords: ['recent','sessions','history'], group: 'Navigation', available: always, execute: a => a.navigate('recents') },
  { id: 'saved', title: 'Saved', keywords: ['insights','bookmarks'], group: 'Navigation', available: always, execute: a => a.navigate('saved') },
  { id: 'projects', title: 'Projects', keywords: ['proj','list'], group: 'Navigation', available: always, execute: a => a.navigate('projects') },
  { id: 'memory', title: 'Memory', keywords: ['mem','knowledge'], group: 'Navigation', available: always, execute: a => a.navigate('memory') },
  { id: 'settings', title: 'Settings', keywords: ['preferences','models'], group: 'Navigation', available: always, execute: a => a.settings() },
  { id: 'theme', title: 'Change Theme', keywords: ['appearance','color','violet'], group: 'Appearance', available: always, execute: menu('themes') },
  { id: 'glass', title: 'Change Glass Intensity', keywords: ['appearance','transparency','blur'], group: 'Appearance', available: always, execute: menu('glass') },
  { id: 'minimize', title: 'Minimize Aristotle', keywords: ['window','hide'], group: 'Window', available: s => Boolean(s.workspaceMode), execute: a => a.minimize() },
  { id: 'expand', title: 'Expand or Compact Aristotle', keywords: ['window','size'], group: 'Window', available: s => Boolean(s.workspaceMode), execute: a => a.expand() },
  { id: 'close', title: 'Close Aristotle', keywords: ['window','hide'], group: 'Window', available: s => Boolean(s.workspaceMode), execute: a => a.close() },
]

export function availableCommands(state: CommandState): AristotleCommand[] {
  const skills = state.skillContext ? availableSkills(state.skillContext).map((skill): AristotleCommand => ({
    id: skill.id, title: skill.title, description: skill.description || skill.preview(state.skillContext!),
    keywords: skill.keywords, group: 'Skills', available: () => true,
    execute: actions => actions.runSkill?.(skill.id),
  })) : []
  const replaced = new Set(['understand','ask','visualize','timeline','save','compare','alternatives','track'])
  const commands = COMMANDS.filter(command => command.available(state) && (!state.skillContext || !replaced.has(command.id)))
  const recents=(state.recents||[]).slice(0,10).map((item):AristotleCommand=>({id:`recent:${item.id}`,title:`Recent: ${item.title}`,
    description:item.app,keywords:['recent',item.app,...item.title.toLocaleLowerCase().split(/\s+/)],group:'Recents',
    available:()=>true,execute:actions=>actions.restoreRecent?.(item.id)}))
  return [...skills,...recents, ...commands.map(command => command.id === 'understand' ? {
    ...command, title: state.sourceKind === 'youtube' ? 'Understand video' : state.sourceKind === 'article' ? 'Understand article' :
      state.sourceKind === 'x' ? 'Analyze post or thread' : state.sourceKind === 'product' ? 'Analyze product' : command.title,
  } : command)]
}

export function searchCommands(commands: readonly AristotleCommand[], query: string): AristotleCommand[] {
  const words = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) return commands.slice(0, 10)
  const score = (command: AristotleCommand) => {
    const title = command.title.toLocaleLowerCase(), aliases = command.keywords.map(item => item.toLocaleLowerCase())
    if (!words.every(word => title.includes(word) || aliases.some(alias => alias.includes(word)))) return 0
    return words.reduce((sum, word) => sum + (title.startsWith(word) ? 10 : title.includes(word) ? 6 :
      aliases.some(alias => alias.startsWith(word)) ? 4 : 2) +
      (command.group.toLocaleLowerCase().startsWith(word) ? 5 : 0) + (command.group === 'Skills' ? 8 : 0), 0)
  }
  return commands.map((command, index) => ({ command, index, rank: score(command) })).filter(item => item.rank > 0)
    .sort((a, b) => b.rank - a.rank || a.index - b.index).slice(0, 10).map(item => item.command)
}
