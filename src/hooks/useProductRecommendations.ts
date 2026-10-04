import { useCallback, useEffect, useRef, useState } from 'react'
import { AnalysisClientError } from '../ai/client'
import { productContentIdentity } from '../shopping/identity'
import type { ProductDocument } from '../shopping/types'
import { freshRecommendation, recommendationCacheKey } from '../shopping/recommendations/cache'
import { requestRecommendations } from '../shopping/recommendations/client'
import { normalizeRecommendationRequest, RecommendationRequestError } from '../shopping/recommendations/request'
import type { ProductRecommendationResult, RecommendationRequest, RecommendationState } from '../shopping/recommendations/types'
import { validateRecommendationResult } from '../shopping/recommendations/validation'
import { readSessionCache, writeSessionCache } from '../browser/sessionCache'

const provider = 'serpapi_google_shopping'
const memory = new Map<string, ProductRecommendationResult>()
const idle: RecommendationState = { status: 'idle' }

export function useProductRecommendations(document?: ProductDocument) {
  const sourceKey = document ? productContentIdentity(document) : ''
  const [state, setState] = useState<RecommendationState>(idle)
  const stateSource = useRef('')
  const generation = useRef(0)
  const active = useRef<{ identity: string; controller: AbortController } | null>(null)
  useEffect(() => {
    generation.current++
    stateSource.current = ''
    active.current?.controller.abort(); active.current = null
    setState(idle)
    return () => { generation.current++; active.current?.controller.abort() }
  }, [sourceKey])
  const recommend = useCallback(async (options: Omit<RecommendationRequest, 'currentProduct'>) => {
    if (!document) return
    const input: RecommendationRequest = { currentProduct: document, ...options }
    stateSource.current = sourceKey
    let normalized: ReturnType<typeof normalizeRecommendationRequest>
    try { normalized = normalizeRecommendationRequest(input) }
    catch (error) {
      setState({ status: 'error', identity: sourceKey, code: 'provider_request_invalid',
        message: error instanceof RecommendationRequestError ? error.message : 'Recommendation request is invalid.' })
      return
    }
    const identity = normalized.queryIdentity
    if (active.current?.identity === identity) return
    active.current?.controller.abort()
    const controller = new AbortController(), token = ++generation.current
    active.current = { identity, controller }
    setState({ status: 'loading', identity })
    const key = recommendationCacheKey(normalized, provider)
    try {
      let result = memory.get(key)
      if (!result || !freshRecommendation(result, normalized)) {
        result = undefined
        try {
          const parsed = validateRecommendationResult(await readSessionCache(key), normalized)
          if (parsed && freshRecommendation(parsed, normalized)) result = parsed
        } catch { /* A cache validation failure must not prevent a fresh provider request. */ }
      }
      result ??= await requestRecommendations(input, normalized, controller.signal)
      if (controller.signal.aborted || generation.current !== token) return
      memory.set(key, result)
      void writeSessionCache(key, result)
      setState({ status: 'ready', identity, result })
    } catch (error) {
      if (controller.signal.aborted || generation.current !== token) return
      const failure = error instanceof AnalysisClientError ? error :
        new AnalysisClientError('analysis_failed', 'Could not find alternatives. Try again.')
      setState({ status: 'error', identity, code: failure.code, message: failure.message })
    } finally { if (active.current?.controller === controller) active.current = null }
  }, [document, sourceKey])
  const clear = useCallback(() => {
    generation.current++
    active.current?.controller.abort(); active.current = null
    stateSource.current = ''
    setState(idle)
  }, [])
  return { state: stateSource.current === sourceKey ? state : idle, recommend, clear }
}
