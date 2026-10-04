import type { AristotleProject } from '../projects/types'
import type { SavedInsight } from '../saved/types'
import type { ApplyRequest } from './types'

const STOP = new Set(['about', 'after', 'also', 'and', 'are', 'for', 'from', 'into', 'more', 'project',
  'that', 'the', 'their', 'this', 'through', 'video', 'what', 'when', 'where', 'which', 'with', 'your'])

export function searchTerms(value: string): string[] {
  return [...new Set(value.toLocaleLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? [])]
    .filter((term) => !STOP.has(term)).slice(0, 80)
}

export function selectRelevantSavedInsights(project: Pick<AristotleProject, 'id' | 'description' | 'type' | 'goals' | 'context'>, sourceText: string,
  insights: SavedInsight[]): ApplyRequest['relevantSavedInsights'] {
  const projectTerms = searchTerms([project.description, project.type, project.goals?.join(' '), project.context]
    .filter(Boolean).join(' ').slice(0, 2_000))
  const sourceTerms = searchTerms(sourceText.slice(0, 3_000))
  const candidates = insights.filter((insight) => insight.projectIds?.includes(project.id))
    .map((insight, index) => {
      const text = `${insight.title} ${insight.content}`.toLocaleLowerCase()
      const projectScore = projectTerms.reduce((score, term) => score + (text.includes(term) ? 1 : 0), 0)
      const sourceScore = sourceTerms.reduce((score, term) => score + (text.includes(term) ? 2 : 0), 0)
      return { insight, index, score: projectScore + sourceScore }
    })
    .sort((a, b) => b.score - a.score || a.index - b.index)
  const selected = candidates.some((item) => item.score > 0)
    ? candidates.filter((item) => item.score > 0).slice(0, 4)
    : candidates.slice(0, 2)
  return selected.map(({ insight }) => ({ id: insight.id, title: insight.title,
    content: insight.content.slice(0, 1_200), sourceTitle: insight.source.title }))
}
