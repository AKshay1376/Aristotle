import { useEffect, useRef, useState, type SetStateAction } from 'react'
import { captureStorageScope, onStorageScopeChange } from '../cloud/scope'
import { initialAristotleContext, type AristotleContext } from './model'

const PREFERENCE_KEY = 'aristotle_context_preferences_v1'
type Preference = Pick<AristotleContext, 'includeCurrentSource' | 'includeProjectContext'>
const preference = (state: AristotleContext): Preference => ({
  includeCurrentSource: state.includeCurrentSource, includeProjectContext: state.includeProjectContext,
})

export function useAristotleContext() {
  const [state, setState] = useState<AristotleContext>(initialAristotleContext)
  const latest = useRef(state); latest.current = state
  const revision = useRef(0)
  const touched = useRef(false)
  const writes = useRef<Promise<unknown>>(Promise.resolve())
  const updateState = (action: SetStateAction<AristotleContext>) => {
    const next = typeof action === 'function' ? action(latest.current) : action
    latest.current = next
    setState(next)
  }

  useEffect(() => {
    const load = () => {
      const generation = ++revision.current, scope = captureStorageScope()
      touched.current = false
      updateState(initialAristotleContext())
      void chrome.storage.local.get(scope.key(PREFERENCE_KEY)).then(stored => {
        if (generation !== revision.current || !scope.isCurrent() || touched.current) return
        const value: unknown = stored[scope.key(PREFERENCE_KEY)]
        if (!value || typeof value !== 'object' || Array.isArray(value)) return
        const item = value as Record<string, unknown>
        updateState(current => ({ ...current,
          includeCurrentSource: typeof item.includeCurrentSource === 'boolean' ? item.includeCurrentSource : current.includeCurrentSource,
          includeProjectContext: typeof item.includeProjectContext === 'boolean' ? item.includeProjectContext : current.includeProjectContext }))
      }).catch(() => { /* Keep safe local defaults if preferences are unavailable. */ })
    }
    load()
    const unsubscribe = onStorageScopeChange(load)
    return () => { revision.current++; unsubscribe() }
  }, [])

  const setPreference = (patch: Partial<Preference>) => {
    touched.current = true
    const next = { ...latest.current, ...patch }
    latest.current = next
    setState(next)
    const scope = captureStorageScope(), value = preference(next)
    const work = async () => {
      if (!scope.isCurrent()) return
      await chrome.storage.local.set({ [scope.key(PREFERENCE_KEY)]: value })
    }
    writes.current = writes.current.then(work, work).catch(() => undefined)
  }

  return { state, setState: updateState, setPreference }
}
