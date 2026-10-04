import { genericSkills } from './generic'
import { youtubeSkills } from './youtube'
import { gmailSkills } from './gmail'
import { githubSkills } from './github'
import { productSkills } from './product'
import type { AristotleSkill, SkillContext } from './types'

export const SKILLS: readonly AristotleSkill[] = Object.freeze([
  ...genericSkills, ...youtubeSkills, ...gmailSkills, ...githubSkills, ...productSkills,
])

const ids = new Set<string>()
for (const skill of SKILLS) {
  if (ids.has(skill.id)) throw new Error(`Duplicate Aristotle skill: ${skill.id}`)
  ids.add(skill.id)
}

export function availableSkills(context: SkillContext): AristotleSkill[] {
  return SKILLS.filter(skill => skill.pageTypes.includes(context.detectedApp.pageType) && skill.availability(context))
    .sort((a,b) => b.priority - a.priority || a.id.localeCompare(b.id))
}

export function suggestedSkills(context: SkillContext, limit = 4): AristotleSkill[] {
  const available = availableSkills(context)
  const specialized = available.filter(skill => skill.app === context.detectedApp.app && skill.app !== 'generic')
  return (specialized.length ? specialized : available).slice(0, limit)
}
