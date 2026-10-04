import type { AppDocument } from './documents'
import type { DetectedApp, SkillApp, SkillPageType } from './detect'

export type SkillEffect =
  | { kind: 'ask'; prompt: string; appDocument: boolean }
  | { kind: 'understand' | 'ask_focus' | 'visualize' | 'save' | 'apply' | 'add_selection' | 'compare' | 'alternatives' | 'track' }
  | { kind: 'visual_mode'; mode: 'timeline' | 'framework' | 'cards' }

export interface SkillContext {
  detectedApp: DetectedApp
  sourceReady: boolean
  hasAnalysis: boolean
  hasSelection: boolean
  hasProject: boolean
  productReady: boolean
  trackReady: boolean
  currentSource?: { url: string; title: string }
  selection?: string
  activeProject?: { id: string; name: string }
  contextTray: { includeCurrentSource: boolean; attachedCount: number }
  analysis?: { kind: string; ready: boolean }
  appDocument?: AppDocument
  userInstruction?: string
}

export interface AristotleSkill {
  id: string
  app: SkillApp
  pageTypes: readonly SkillPageType[]
  title: string
  description?: string
  keywords: readonly string[]
  priority: number
  requiresAI?: boolean
  requiresSource?: boolean
  requiresSelection?: boolean
  requiresProject?: boolean
  preview(context: SkillContext): string
  availability(context: SkillContext): boolean
  execute(context: SkillContext): SkillEffect
}
