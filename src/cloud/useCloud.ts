import { useCallback, useEffect, useRef, useState } from 'react'
import { getCloudClient, cloudConfigured } from './client'
import { captureStorageScope, getStorageUserId, scopedKey } from './scope'
import { APPLIED_RESULTS_KEY, guestDataCounts, importGuestData, migrationDecision, queueAppliedResult,
  skipGuestImport, syncCloud } from './sync'
import { PROJECTS_KEY } from '../projects/storage'
import { SAVED_INSIGHTS_KEY } from '../saved/storage'
import { DELETIONS_KEY } from './tombstones'
import type { AppliedResultRecord } from './mappers'
import { applyAuthSession, authenticate, endAuthSession } from './auth'
import { requestMemoryIndex } from '../memory/client'

type SyncStatus = 'local' | 'syncing' | 'synced' | 'offline' | 'error'
export function useCloud() {
  const [userId, setUserId] = useState<string>()
  const [email, setEmail] = useState<string>()
  const [status, setStatus] = useState<SyncStatus>('local')
  const [error, setError] = useState('')
  const [migration, setMigration] = useState<{ projects: number; insights: number }>()
  const [memoryStatus, setMemoryStatus] = useState<'idle' | 'indexing' | 'ready' | 'unavailable'>('idle')
  const busy = useRef(false)
  const syncRun = useRef(0)
  const indexBusy = useRef(false)
  const indexRun = useRef(0)
  const indexPending = useRef(false)
  const needsMemoryIndex = useRef(true)
  const lifecycle = useRef(0)
  const indexTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const rerun = useRef(false)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  const indexMemory = useCallback(async (id: string) => {
    if (indexBusy.current) { indexPending.current = true; return }
    if (getStorageUserId() !== id || !navigator.onLine) return
    needsMemoryIndex.current = false
    const startedIn = lifecycle.current
    const run = ++indexRun.current
    indexBusy.current = true
    setMemoryStatus('indexing')
    try {
      const result = await requestMemoryIndex()
      if (lifecycle.current === startedIn && getStorageUserId() === id) {
        if (result.remaining > 0) indexTimer.current = setTimeout(() => { void indexMemory(id) }, 20_000)
        else setMemoryStatus('ready')
      }
    } catch {
      if (lifecycle.current === startedIn && getStorageUserId() === id) {
        needsMemoryIndex.current = true
        setMemoryStatus('unavailable')
      }
    } finally {
      if (indexRun.current === run) {
        indexBusy.current = false
        if (lifecycle.current === startedIn && indexPending.current && getStorageUserId() === id) {
          indexPending.current = false
          if (indexTimer.current) clearTimeout(indexTimer.current)
          indexTimer.current = setTimeout(() => { void indexMemory(id) }, 1_000)
        }
      }
    }
  }, [])

  const sync = useCallback(async () => {
    const id = getStorageUserId()
    if (!id || !cloudConfigured()) return
    const startedIn = lifecycle.current
    if (busy.current) { rerun.current = true; return }
    if (!navigator.onLine) { setStatus('offline'); return }
    const run = ++syncRun.current
    busy.current = true
    setStatus('syncing')
    setError('')
    try {
      await syncCloud(id)
      if (lifecycle.current === startedIn && getStorageUserId() === id) {
        setStatus('synced')
        if (needsMemoryIndex.current) void indexMemory(id)
      }
    } catch {
      if (lifecycle.current === startedIn && getStorageUserId() === id) {
        setStatus(navigator.onLine ? 'error' : 'offline')
        setError(navigator.onLine ? 'Cloud sync unavailable. Local data remains available.' : 'Cloud is offline. Local data remains available.')
      }
    } finally {
      if (syncRun.current === run) {
        busy.current = false
        if (lifecycle.current === startedIn && rerun.current) { rerun.current = false; void sync() }
      }
    }
  }, [indexMemory])

  const schedule = useCallback(() => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => { void sync() }, 600)
  }, [sync])

  useEffect(() => {
    const client = getCloudClient()
    if (!client) return
    lifecycle.current++
    let active = true
    let handledUser: string | null | undefined
    const handle = async (session: Awaited<ReturnType<typeof client.auth.getSession>>['data']['session']) => {
      if (!active) return
      const id = session?.user.id
      applyAuthSession(session)
      setUserId(id)
      setEmail(session?.user.email)
      if (handledUser === (id ?? null)) return
      handledUser = id ?? null
      lifecycle.current++
      syncRun.current++
      indexRun.current++
      busy.current = false
      indexBusy.current = false
      rerun.current = false
      if (timer.current) clearTimeout(timer.current)
      needsMemoryIndex.current = true
      setStatus(id ? navigator.onLine ? 'syncing' : 'offline' : 'local')
      setMigration(undefined)
      setError('')
      setMemoryStatus('idle')
      indexPending.current = false
      if (indexTimer.current) clearTimeout(indexTimer.current)
      if (id) {
        const [decision, counts] = await Promise.all([migrationDecision(id), guestDataCounts()])
        if (!active || getStorageUserId() !== id) return
        if (!decision && counts.projects + counts.insights > 0) setMigration(counts)
        schedule()
      }
    }
    let authVersion = 0
    const { data: { subscription } } = client.auth.onAuthStateChange((_event, session) => {
      authVersion++
      void handle(session)
    })
    const restoringVersion = authVersion
    void client.auth.getSession().then(({ data, error: issue }) => {
      if (!active || authVersion !== restoringVersion) return
      if (issue) throw issue
      void handle(data.session)
    }).catch(() => {
      if (active && authVersion === restoringVersion) {
        setError('Could not restore the cloud session.'); setStatus('error')
      }
    })
    const changed = (changes: { [key: string]: chrome.storage.StorageChange }, area: string) => {
      if (area !== 'local' || !getStorageUserId()) return
      const keys = [PROJECTS_KEY, SAVED_INSIGHTS_KEY, DELETIONS_KEY, APPLIED_RESULTS_KEY].map(scopedKey)
      const changedKeys = keys.filter((key) => changes[key] &&
        JSON.stringify(changes[key].newValue) !== JSON.stringify(changes[key].oldValue))
      if (changedKeys.length) {
        // Project associations and applied results also contribute to Memory.
        needsMemoryIndex.current = true
        schedule()
      }
    }
    chrome.storage.onChanged.addListener(changed)
    window.addEventListener('online', schedule)
    const offline = () => setStatus('offline')
    window.addEventListener('offline', offline)
    return () => {
      active = false
      lifecycle.current++
      syncRun.current++
      indexRun.current++
      busy.current = false
      indexBusy.current = false
      rerun.current = false
      indexPending.current = false
      subscription.unsubscribe()
      chrome.storage.onChanged.removeListener(changed)
      window.removeEventListener('online', schedule)
      window.removeEventListener('offline', offline)
      if (timer.current) clearTimeout(timer.current)
      if (indexTimer.current) clearTimeout(indexTimer.current)
    }
  }, [schedule])

  const signIn = async (address: string, password: string, register: boolean): Promise<string> => {
    const client = getCloudClient()
    if (!client) return 'Supabase is not configured.'
    const response = await authenticate(client, address, password, register)
    return response.message
  }

  const signOut = async (): Promise<void> => {
    const client = getCloudClient()
    if (!client) return
    try {
      await endAuthSession(client)
      if (getStorageUserId()) return
      setUserId(undefined); setEmail(undefined); setStatus('local'); setMemoryStatus('idle')
    } catch { setError('Could not sign out. Try again.') }
  }

  const decideMigration = async (importData: boolean): Promise<void> => {
    if (!userId) return
    const scope = captureStorageScope()
    try {
      if (importData) await importGuestData(userId)
      else await skipGuestImport(userId)
      if (!scope.isCurrent()) return
      setMigration(undefined)
      schedule()
    } catch {
      if (scope.isCurrent()) setError('Could not import local data. It remains saved on this device.')
    }
  }

  const saveApplied = async (record: AppliedResultRecord): Promise<void> => {
    await queueAppliedResult(record)
    schedule()
  }

  return { configured: cloudConfigured(), userId, email, status, error, migration, memoryStatus,
    signIn, signOut, decideMigration, syncNow: sync, saveApplied }
}
