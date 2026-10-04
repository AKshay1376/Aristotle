import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { captureStorageScope, onStorageScopeChange, scopedKey } from '../cloud/scope'
import { selectRelevantSavedInsights } from '../apply/retrieval'
import type { SavedInsight } from '../saved/types'
import type { AristotleProject } from './types'
import { ACTIVE_PROJECT_KEY, persistActiveProjectId, readActiveProjectId, resolveActiveProject } from './activeProject'

export function useActiveProjectContext(projects: AristotleProject[], ready: boolean, insights: SavedInsight[], sourceText: string,
  memoryAvailability: 'idle' | 'indexing' | 'ready' | 'unavailable', userId?: string) {
  const [selection, setSelection] = useState<{ id?: string; scope: ReturnType<typeof captureStorageScope> }>()
  const [error, setError] = useState('')
  const revision = useRef(0)
  useEffect(() => {
    const load = () => {
      const generation = ++revision.current
      setSelection(undefined); setError('')
      const scope = captureStorageScope()
      void readActiveProjectId().then((id) => {
        if (generation === revision.current && scope.isCurrent()) setSelection({ id, scope })
      }).catch(() => { if (generation === revision.current && scope.isCurrent()) setError('Could not restore Project context.') })
    }
    load()
    const unsubscribe = onStorageScopeChange(load)
    if (typeof chrome === 'undefined' || !chrome.storage?.onChanged) return () => { revision.current++; unsubscribe() }
    const changed = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area === 'local' && changes[scopedKey(ACTIVE_PROJECT_KEY)]) load()
    }
    chrome.storage.onChanged.addListener(changed)
    return () => { revision.current++; unsubscribe(); chrome.storage.onChanged.removeListener(changed) }
  }, [])
  const project = ready && selection?.scope.isCurrent() ? resolveActiveProject(selection.id, projects) : undefined
  useEffect(() => {
    if (ready && selection?.scope.isCurrent() && selection.id && !project) {
      setSelection({ scope: selection.scope })
      void persistActiveProjectId().catch(() => { if (selection.scope.isCurrent()) setError('Could not clear deleted Project context.') })
    }
  }, [ready, project, selection])
  const select = async (id: string) => {
    const scope = captureStorageScope()
    const resolved = resolveActiveProject(id, projects)
    if (id && !resolved) return
    setSelection({ id: resolved?.id, scope }); setError('')
    try { await persistActiveProjectId(resolved?.id) }
    catch { if (scope.isCurrent()) setError('Could not remember Project context. Try selecting it again.') }
  }
  const relevantSavedKnowledge = useMemo(() => project ? selectRelevantSavedInsights(project, sourceText, insights) : [],
    [project, insights, sourceText])
  return { ready: ready && Boolean(selection?.scope.isCurrent() || error), project, projectId: project?.id, goals: project?.goals ?? [], context: project?.context,
    linkedInsightCount: project ? insights.filter((item) => item.projectIds?.includes(project.id)).length : 0,
    relevantSavedKnowledge, memoryAvailability: userId ? memoryAvailability : 'unavailable' as const, select, error }
}
export type ActiveProjectContextValue = ReturnType<typeof useActiveProjectContext>
export const ActiveProjectContext = createContext<ActiveProjectContextValue | undefined>(undefined)
export const useActiveProject = () => useContext(ActiveProjectContext)
