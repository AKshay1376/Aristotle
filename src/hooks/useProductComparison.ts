import { useCallback, useEffect, useRef, useState } from 'react'
import { AnalysisClientError } from '../ai/client'
import type { ProductDocument } from '../shopping/types'
import { comparisonCacheKey, isFreshComparison } from '../shopping/comparison/cache'
import { requestProductComparison } from '../shopping/comparison/client'
import { productSearchQuery } from '../shopping/comparison/query'
import type { ComparisonState, ProductComparison } from '../shopping/comparison/types'
import { validateProductComparison } from '../shopping/comparison/validation'
import { readSessionCache, removeSessionCache, writeSessionCache } from '../browser/sessionCache'

const idle: ComparisonState = { status: 'idle' }
const provider = 'serpapi_google_shopping'
const memory = new Map<string, ProductComparison>()
async function cached(document: ProductDocument): Promise<ProductComparison | undefined> {
  const key = comparisonCacheKey(document, provider)
  const local = memory.get(key)
  if (local && isFreshComparison(local, document)) return local
  memory.delete(key)
  try {
    const parsed = validateProductComparison(await readSessionCache(key), document)
    if (parsed && isFreshComparison(parsed, document)) { memory.set(key, parsed); return parsed }
    await removeSessionCache(key)
  } catch { /* Cache misses should not prevent comparison. */ }
  return undefined
}
async function save(document: ProductDocument, comparison: ProductComparison) {
  const key = comparisonCacheKey(document, provider)
  memory.set(key, comparison)
  await writeSessionCache(key, comparison)
}

export function useProductComparison(document?: ProductDocument) {
  const identity = document ? comparisonCacheKey(document, provider) : undefined
  const [state, setState] = useState<ComparisonState>(idle)
  const generation = useRef(0)
  const active = useRef<{ identity: string; controller: AbortController } | null>(null)
  useEffect(() => {
    const token = ++generation.current
    active.current?.controller.abort(); active.current = null; setState(idle)
    if (!document || !identity) return
    void cached(document).then((comparison) => {
      if (comparison && generation.current === token) setState({ status: 'ready', identity, comparison })
    })
    return () => { generation.current++; active.current?.controller.abort() }
  }, [document?.sourceId, identity])
  const compare = useCallback(async () => {
    if (!document || !identity) return
    if (active.current?.identity === identity) return
    const controller = new AbortController(), token = ++generation.current
    active.current = { identity, controller }; setState({ status: 'loading', identity })
    try {
      const comparison = await cached(document) ?? await requestProductComparison(document, controller.signal)
      if (controller.signal.aborted || generation.current !== token) return
      if (comparison.queryIdentity !== productSearchQuery(document).identity) return
      await save(document, comparison)
      if (generation.current === token) setState({ status: 'ready', identity, comparison })
    } catch (error) {
      if (controller.signal.aborted || generation.current !== token) return
      const failure = error instanceof AnalysisClientError ? error :
        new AnalysisClientError('analysis_failed', 'Could not compare this product.')
      setState({ status: 'error', identity, code: failure.code, message: failure.message })
    } finally { if (active.current?.controller === controller) active.current = null }
  }, [document, identity])
  return { state: 'identity' in state && state.identity === identity ? state : idle, compare }
}
