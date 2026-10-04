import { useCallback, useEffect, useState } from 'react'
import { getSavedInsights, isInsightSaved, parseSavedInsights, removeInsight, saveInsight, SAVED_INSIGHTS_KEY } from './storage'
import type { SavedInsight, SavedInsightDraft } from './types'
import { setInsightProject } from '../projects/relations'
import { captureStorageScope, onStorageScopeChange, scopedKey } from '../cloud/scope'

type SavedState = { status: 'loading' | 'ready' | 'error'; insights: SavedInsight[]; error?: string }

export function useSavedInsights() {
  const [state, setState] = useState<SavedState>({ status: 'loading', insights: [] })

  useEffect(() => {
    let disposed = false
    let generation = 0
    const reload = () => {
      const current = ++generation
      setState({ status: 'loading', insights: [] })
      void getSavedInsights().then((insights) => {
        if (!disposed && generation === current) setState({ status: 'ready', insights })
      }).catch((error: unknown) => {
        if (!disposed && generation === current) setState({ status: 'error', insights: [], error: error instanceof Error ? error.message : 'Saved insights are unavailable.' })
      })
    }
    reload()
    const unsubscribe = onStorageScopeChange(reload)
    if (typeof chrome === 'undefined' || !chrome.storage?.onChanged) return () => { disposed = true; unsubscribe() }
    const onChanged = (changes: { [key: string]: chrome.storage.StorageChange }, areaName: string) => {
      const key = scopedKey(SAVED_INSIGHTS_KEY)
      if (areaName !== 'local' || !changes[key]) return
      setState({ status: 'ready', insights: parseSavedInsights(changes[key].newValue) })
    }
    chrome.storage.onChanged.addListener(onChanged)
    return () => { disposed = true; unsubscribe(); chrome.storage.onChanged.removeListener(onChanged) }
  }, [])

  const save = useCallback(async (draft: SavedInsightDraft) => {
    const scope = captureStorageScope()
    try {
      const result = await saveInsight(draft)
      if (!scope.isCurrent()) return undefined
      setState((current) => ({ status: 'ready', insights: [result.item, ...current.insights.filter((item) => item.id !== result.item.id)] }))
      return result
    } catch (error) {
      if (!scope.isCurrent()) return undefined
      setState((current) => ({ ...current, error: error instanceof Error ? error.message : 'Could not save this insight.' }))
      return undefined
    }
  }, [])

  const remove = useCallback(async (id: string) => {
    const scope = captureStorageScope()
    try {
      const removed = await removeInsight(id)
      if (!scope.isCurrent()) return false
      if (removed) setState((current) => ({ ...current, error: undefined, insights: current.insights.filter((item) => item.id !== id) }))
      return removed
    } catch (error) {
      if (!scope.isCurrent()) return false
      setState((current) => ({ ...current, error: error instanceof Error ? error.message : 'Could not remove this insight.' }))
      return false
    }
  }, [])

  const assignProject = useCallback(async (insightId: string, projectId: string, included: boolean) => {
    const scope = captureStorageScope()
    try {
      const updated = await setInsightProject(insightId, projectId, included)
      if (!scope.isCurrent()) return false
      if (updated) setState((current) => ({ ...current, error: undefined,
        insights: current.insights.map((item) => item.id === updated.id ? updated : item) }))
      return Boolean(updated)
    } catch (error) {
      if (!scope.isCurrent()) return false
      setState((current) => ({ ...current, error: error instanceof Error ? error.message : 'Could not update project assignment.' }))
      return false
    }
  }, [])

  return {
    ...state,
    save,
    remove,
    assignProject,
    isSaved: (draft: SavedInsightDraft) => isInsightSaved(draft, state.insights),
  }
}
