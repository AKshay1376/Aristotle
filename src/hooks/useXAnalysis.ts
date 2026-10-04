import { useCallback, useEffect, useRef, useState } from 'react'
import { AnalysisClientError, getBackendIdentity } from '../ai/client'
import { generationIdentityFor } from '../ai/generationIdentity'
import { requestXAnalysis } from '../x/client'
import { xContentIdentity, getXPostId } from '../x/identity'
import type { XAnalysis, XAnalysisState, XThreadDocument } from '../x/types'
import { validateXAnalysis } from '../x/validation'
import type { CurrentPage } from '../lib/currentPage'
import type { PageContentState } from '../types/pageContent'
import { readSessionCache, writeSessionCache } from '../browser/sessionCache'

const idle: XAnalysisState = { status: 'idle' }
const cache = new Map<string, XAnalysis>()
const cacheKey = (backend: string, identity: string) => `atreus_x_${backend}_${identity}`
async function readCache(backend: string, identity: string, document: XThreadDocument): Promise<XAnalysis | undefined> {
  const key = cacheKey(backend, identity)
  if (cache.has(key)) return cache.get(key)
  try {
    const result = validateXAnalysis(await readSessionCache(key), document)
    if (result) cache.set(key, result)
    return result
  } catch { return undefined }
}
async function writeCache(backend: string, identity: string, result: XAnalysis) {
  const key = cacheKey(backend, identity)
  cache.set(key, result)
  await writeSessionCache(key, result)
}

export function useXAnalysis(page: CurrentPage, content: PageContentState) {
  const postId = page.status === 'connected' && (page.pageType === 'x_post' || page.pageType === 'x_thread')
    ? getXPostId(page.url) : undefined
  const document = content.status === 'ready' && content.content?.url === page.url &&
    content.content.x?.rootPostId === postId ? content.content.x : undefined
  const identity = document ? xContentIdentity(document) : undefined
  const [state, setState] = useState<XAnalysisState>(idle)
  const generation = useRef(0)
  const active = useRef<{ identity: string; controller: AbortController } | null>(null)

  useEffect(() => {
    const token = ++generation.current
    active.current?.controller.abort(); active.current = null
    setState(idle)
    if (!identity || !document) return
    const controller = new AbortController()
    void getBackendIdentity(controller.signal, 'x_analysis').then((backend) => readCache(backend, identity, document)).then((analysis) => {
      if (analysis && generation.current === token) setState({ status: 'ready', identity, analysis })
    }).catch(() => { /* Summarize reports server failure when clicked. */ })
    return () => { controller.abort(); generation.current++; active.current?.controller.abort() }
  }, [identity])

  const analyze = useCallback(async () => {
    if (!document || !identity) {
      setState({ status: 'error', code: 'unsupported_page', message: content.status === 'loading'
        ? 'X post is still loading. Try again shortly.' : 'X post content unavailable.' })
      return
    }
    if (active.current?.identity === identity) return
    const controller = new AbortController()
    const token = ++generation.current
    active.current = { identity, controller }
    setState({ status: 'loading', identity })
    try {
      const backend = await getBackendIdentity(controller.signal, 'x_analysis')
      const cached = await readCache(backend, identity, document)
      if (controller.signal.aborted || generation.current !== token) return
      const analysis = cached || await requestXAnalysis(document, controller.signal)
      if (controller.signal.aborted || generation.current !== token) return
      if (!cached) await writeCache(generationIdentityFor(analysis, backend), identity, analysis)
      if (generation.current === token) setState({ status: 'ready', identity, analysis })
    } catch (error) {
      if (controller.signal.aborted || generation.current !== token) return
      const failure = error instanceof AnalysisClientError ? error
        : new AnalysisClientError('analysis_failed', 'X analysis could not be completed.')
      setState({ status: 'error', identity, code: failure.code, message: failure.message })
    } finally { if (active.current?.controller === controller) active.current = null }
  }, [identity, document, content.status])

  return { document, state: identity && 'identity' in state && state.identity === identity ? state :
    state.status === 'error' && !state.identity ? state : idle, analyze }
}
