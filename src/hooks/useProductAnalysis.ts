import { useCallback, useEffect, useRef, useState } from 'react'
import { AnalysisClientError, getBackendIdentity } from '../ai/client'
import { generationIdentityFor } from '../ai/generationIdentity'
import type { CurrentPage } from '../lib/currentPage'
import { requestProductAnalysis } from '../shopping/client'
import { productContentIdentity } from '../shopping/identity'
import type { ProductAnalysis, ProductAnalysisState } from '../shopping/types'
import { validateProductAnalysis } from '../shopping/validation'
import type { PageContentState } from '../types/pageContent'
import { readSessionCache, writeSessionCache } from '../browser/sessionCache'

const idle: ProductAnalysisState = { status: 'idle' }
const cache = new Map<string, ProductAnalysis>()
const keyFor = (backend: string, identity: string) => `atreus_product_${backend}_${identity}`
async function readCache(backend: string, identity: string): Promise<ProductAnalysis | undefined> {
  const key = keyFor(backend, identity)
  if (cache.has(key)) return cache.get(key)
  try { const analysis = validateProductAnalysis(await readSessionCache(key)); if (analysis) cache.set(key, analysis); return analysis }
  catch { return undefined }
}
async function writeCache(backend: string, identity: string, analysis: ProductAnalysis) {
  const key = keyFor(backend, identity)
  cache.set(key, analysis)
  await writeSessionCache(key, analysis)
}

export function useProductAnalysis(page: CurrentPage, content: PageContentState) {
  const document = page.status === 'connected' && page.pageType === 'ecommerce_product' && content.status === 'ready' &&
    content.content?.url === page.url ? content.content.shopping?.product : undefined
  const identity = document ? productContentIdentity(document) : undefined
  const [state, setState] = useState<ProductAnalysisState>(idle)
  const generation = useRef(0)
  const active = useRef<{ identity: string; controller: AbortController } | null>(null)
  useEffect(() => {
    const token = ++generation.current
    active.current?.controller.abort(); active.current = null; setState(idle)
    if (!identity) return
    const controller = new AbortController()
    void getBackendIdentity(controller.signal, 'product_analysis').then((backend) => readCache(backend, identity)).then((analysis) => {
      if (analysis && generation.current === token) setState({ status: 'ready', identity, analysis })
    }).catch(() => { /* Summarize surfaces the server error. */ })
    return () => { controller.abort(); generation.current++; active.current?.controller.abort() }
  }, [identity])
  const analyze = useCallback(async () => {
    if (!document || !identity) {
      setState({ status: 'error', code: 'unsupported_page', message: 'Product details are unavailable.' }); return
    }
    if (active.current?.identity === identity) return
    const controller = new AbortController(), token = ++generation.current
    active.current = { identity, controller }; setState({ status: 'loading', identity })
    try {
      const backend = await getBackendIdentity(controller.signal, 'product_analysis')
      const cached = await readCache(backend, identity)
      if (controller.signal.aborted || generation.current !== token) return
      const analysis = cached || await requestProductAnalysis(document, controller.signal)
      if (controller.signal.aborted || generation.current !== token) return
      if (!cached) await writeCache(generationIdentityFor(analysis, backend), identity, analysis)
      if (generation.current === token) setState({ status: 'ready', identity, analysis })
    } catch (error) {
      if (controller.signal.aborted || generation.current !== token) return
      const failure = error instanceof AnalysisClientError ? error : new AnalysisClientError('analysis_failed', 'Product analysis could not be completed.')
      setState({ status: 'error', identity, code: failure.code, message: failure.message })
    } finally { if (active.current?.controller === controller) active.current = null }
  }, [document, identity])
  return { document, state: identity && 'identity' in state && state.identity === identity ? state :
    state.status === 'error' && !state.identity ? state : idle, analyze }
}
