import { useCallback, useEffect, useState } from 'react'
import { createProject, deleteProject, getProjects, parseProjects, PROJECTS_KEY, updateProject } from './storage'
import type { AristotleProject, ProjectFields } from './types'
import { captureStorageScope, onStorageScopeChange, scopedKey } from '../cloud/scope'

type State = { status: 'loading' | 'ready' | 'error'; projects: AristotleProject[]; error?: string }

export function useProjects() {
  const [state, setState] = useState<State>({ status: 'loading', projects: [] })

  useEffect(() => {
    let disposed = false
    let generation = 0
    const reload = () => {
      const current = ++generation
      setState({ status: 'loading', projects: [] })
      void getProjects().then((projects) => {
        if (!disposed && generation === current) setState({ status: 'ready', projects })
      }).catch((error: unknown) => {
        if (!disposed && generation === current) setState({ status: 'error', projects: [], error: error instanceof Error ? error.message : 'Projects are unavailable.' })
      })
    }
    reload()
    const unsubscribe = onStorageScopeChange(reload)
    if (typeof chrome === 'undefined' || !chrome.storage?.onChanged) return () => { disposed = true; unsubscribe() }
    const onChanged = (changes: { [key: string]: chrome.storage.StorageChange }, areaName: string) => {
      const key = scopedKey(PROJECTS_KEY)
      if (areaName !== 'local' || !changes[key]) return
      setState({ status: 'ready', projects: parseProjects(changes[key].newValue) })
    }
    chrome.storage.onChanged.addListener(onChanged)
    return () => { disposed = true; unsubscribe(); chrome.storage.onChanged.removeListener(onChanged) }
  }, [])

  const create = useCallback(async (fields: ProjectFields) => {
    const scope = captureStorageScope()
    try {
      const project = await createProject(fields)
      if (!scope.isCurrent()) return undefined
      setState((current) => ({ status: 'ready', projects: [project, ...current.projects.filter((item) => item.id !== project.id)] }))
      return project
    } catch (error) {
      if (!scope.isCurrent()) return undefined
      setState((current) => ({ ...current, error: error instanceof Error ? error.message : 'Could not create Project.' }))
      return undefined
    }
  }, [])

  const update = useCallback(async (id: string, fields: ProjectFields) => {
    const scope = captureStorageScope()
    try {
      const project = await updateProject(id, fields)
      if (!scope.isCurrent()) return undefined
      if (project) setState((current) => ({ status: 'ready', projects: current.projects.map((item) => item.id === id ? project : item) }))
      return project
    } catch (error) {
      if (!scope.isCurrent()) return undefined
      setState((current) => ({ ...current, error: error instanceof Error ? error.message : 'Could not update Project.' }))
      return undefined
    }
  }, [])

  const remove = useCallback(async (id: string) => {
    const scope = captureStorageScope()
    try {
      const removed = await deleteProject(id)
      if (!scope.isCurrent()) return false
      if (removed) setState((current) => ({ status: 'ready', projects: current.projects.filter((item) => item.id !== id) }))
      return removed
    } catch (error) {
      if (!scope.isCurrent()) return false
      setState((current) => ({ ...current, error: error instanceof Error ? error.message : 'Could not delete Project.' }))
      return false
    }
  }, [])

  return { ...state, create, update, remove }
}
