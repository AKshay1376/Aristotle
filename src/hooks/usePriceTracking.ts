import { useCallback, useEffect, useRef, useState } from 'react'
import { productSearchQuery } from '../shopping/comparison/query'
import type { ProductDocument } from '../shopping/types'
import { checkPriceNow, deletePriceTracking, listTracking, startPriceTracking, togglePriceTracking } from '../shopping/tracking/client'
import type { StartTrackingInput, TrackingRecord } from '../shopping/tracking/types'
import { captureStorageScope, onStorageScopeChange } from '../cloud/scope'

const keyFor = (userId?: string) => `atreus_tracking_cache_v1:${userId ?? 'guest'}`
const validRecords = (value: unknown): TrackingRecord[] => Array.isArray(value)
  ? value.filter((item) => item && typeof item === 'object' && item.product && Array.isArray(item.snapshots) &&
    Array.isArray(item.alerts) && Array.isArray(item.events)).slice(0, 100) as TrackingRecord[] : []

export function usePriceTracking(userId?: string) {
  const [items, setItems] = useState<TrackingRecord[]>([])
  const [status, setStatus] = useState<'loading' | 'ready' | 'offline'>('loading')
  const [error, setError] = useState('')
  const [busyId, setBusyId] = useState<string>()
  const generation = useRef(0)
  const scope = keyFor(userId)
  const currentScope = useRef(scope)
  currentScope.current = scope
  const replace = useCallback((next: TrackingRecord[]) => {
    setItems(next)
    void chrome.storage.local.set({ [scope]: next }).catch(() => {})
  }, [scope])
  const refresh = useCallback(async () => {
    const account = captureStorageScope()
    const token = ++generation.current
    try {
      const result = await listTracking(userId)
      if (!account.isCurrent() || currentScope.current !== scope || generation.current !== token) return
      replace(validRecords(result.items)); setStatus('ready'); setError('')
    } catch (issue) {
      if (!account.isCurrent() || currentScope.current !== scope || generation.current !== token) return
      setStatus('offline'); setError(issue instanceof Error ? issue.message : 'Price tracking is unavailable.')
    }
  }, [userId, replace, scope])
  useEffect(() => onStorageScopeChange(() => {
    generation.current++
    setItems([]); setStatus('loading'); setError(''); setBusyId(undefined)
  }), [])
  useEffect(() => {
    generation.current++
    setItems([]); setStatus('loading'); setError('')
    void chrome.storage.local.get(scope).then((stored) => {
      if (currentScope.current === scope) setItems(validRecords(stored[scope]))
    }).catch(() => {}).finally(() => { if (currentScope.current === scope) void refresh() })
    return () => { generation.current++ }
  }, [scope, refresh])
  const mutate = async (id: string, task: () => Promise<TrackingRecord | undefined>, deleting = false) => {
    const account = captureStorageScope()
    const startedScope = scope
    setBusyId(id); setError('')
    try {
      const item = await task()
      if (!account.isCurrent() || currentScope.current !== startedScope) return undefined
      if (deleting) replace(items.filter((entry) => entry.product.id !== id))
      else if (item) replace([item, ...items.filter((entry) => entry.product.id !== item.product.id)])
      setStatus('ready')
      return item
    } catch (issue) {
      if (account.isCurrent() && currentScope.current === startedScope)
        setError(issue instanceof Error ? issue.message : 'Price tracking request failed.')
      return undefined
    } finally { if (account.isCurrent() && currentScope.current === startedScope) setBusyId(undefined) }
  }
  const start = (input: StartTrackingInput) => mutate('new', async () => (await startPriceTracking(input, userId)).item)
  const check = async (id: string) => {
    const item = await mutate(id, async () => (await checkPriceNow(id, userId)).item)
    if (item?.events.some((event) => event.status === 'pending'))
      void chrome.runtime.sendMessage({ type: 'ATREUS_PRICE_ALERTS_READY' }).catch(() => {})
    return item
  }
  const toggle = (id: string, enabled: boolean) => mutate(id, async () => (await togglePriceTracking(id, enabled, userId)).item)
  const remove = (id: string) => mutate(id, async () => { await deletePriceTracking(id, userId); return undefined }, true)
  const forProduct = (document?: ProductDocument) => document ? items.filter((item) =>
    item.product.sourceProductId === document.sourceId &&
    productSearchQuery(item.product.document).identity === productSearchQuery(document).identity) : []
  return { items, status, error, busyId, refresh, start, check, toggle, remove, forProduct }
}
