import type { SavedInsight } from '../saved/types'
import { setInsightProjectMembership } from '../saved/storage'
import { getProjectById } from './storage'
import { captureStorageScope } from '../cloud/scope'

export function projectInsights(projectId: string, insights: SavedInsight[]): SavedInsight[] {
  return insights.filter((insight) => insight.projectIds?.includes(projectId))
}

export function projectInsightCount(projectId: string, insights: SavedInsight[]): number {
  return projectInsights(projectId, insights).length
}

export async function setInsightProject(insightId: string, projectId: string, included: boolean): Promise<SavedInsight | undefined> {
  const scope = captureStorageScope()
  const project = await getProjectById(projectId)
  scope.assertCurrent()
  if (!project) throw new Error('This project is no longer available.')
  const insight = await setInsightProjectMembership(insightId, projectId, included)
  if (!insight) throw new Error('This saved insight is no longer available.')
  return insight
}
