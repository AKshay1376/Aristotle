import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AnalysisClientError, getBackendIdentity } from '../ai/client'
import { generationIdentityFor } from '../ai/generationIdentity'
import { requestArticleAnalysis } from '../article/client'
import { validateArticleAnalysis } from '../article/validation'
import { articleIdentity, buildArticleDocument } from '../article/document'
import type { ArticleAnalysis, ArticleAnalysisState, ArticleDocument } from '../article/types'
import type { CurrentPage } from '../lib/currentPage'
import type { PageContentState } from '../types/pageContent'
import { readSessionCache, writeSessionCache } from '../browser/sessionCache'

const idle: ArticleAnalysisState = { status: 'idle' }
const memoryCache = new Map<string, ArticleAnalysis>()
const cacheKey = (backend: string, identity: string) => `atreus_article_${backend}_${identity}`

async function readCache(backend: string, identity: string, document: ArticleDocument): Promise<ArticleAnalysis | undefined> {
  const key = cacheKey(backend, identity)
  if (memoryCache.has(key)) return memoryCache.get(key)
  try {
    const value = validateArticleAnalysis(await readSessionCache(key), document)
    if (value) memoryCache.set(key, value)
    return value
  } catch { return undefined }
}

async function writeCache(backend: string, identity: string, value: ArticleAnalysis) {
  const key = cacheKey(backend, identity)
  memoryCache.set(key, value)
  await writeSessionCache(key, value)
}

export function useArticleAnalysis(page: CurrentPage, content: PageContentState) {
  const document = useMemo(() => buildArticleDocument(page, content),
    [page.status, page.pageType, page.url, page.title, content.status, content.content])
  const identity = document ? articleIdentity(document) : undefined
  const [state, setState] = useState<ArticleAnalysisState>(idle)
  const generation = useRef(0)
  const active = useRef<{ identity: string; controller: AbortController } | null>(null)

  useEffect(() => {
    const token = ++generation.current
    active.current?.controller.abort()
    active.current = null
    setState(idle)
    if (!identity) return
    const controller = new AbortController()
    void getBackendIdentity(controller.signal, 'article_analysis').then((backend) => readCache(backend, identity, document!)).then((analysis) => {
      if (analysis && generation.current === token) setState({ status: 'ready', identity, analysis })
    }).catch(() => { /* The button reports server errors. */ })
    return () => { controller.abort(); generation.current++; active.current?.controller.abort() }
  }, [identity])

  const analyze = useCallback(async () => {
    if (!document || !identity) {
      setState({ status: 'error', code: 'unsupported_page', message: content.status === 'loading'
        ? 'Article content is still loading. Try again shortly.' : 'Article content unavailable.' })
      return
    }
    if (active.current?.identity === identity) return
    const controller = new AbortController()
    const token = ++generation.current
    active.current = { identity, controller }
    setState({ status: 'loading', identity })
    try {
      const backend = await getBackendIdentity(controller.signal, 'article_analysis')
      const cached = await readCache(backend, identity, document)
      if (controller.signal.aborted || generation.current !== token) return
      const analysis = cached || await requestArticleAnalysis(document, controller.signal)
      if (controller.signal.aborted || generation.current !== token) return
      if (!cached) await writeCache(generationIdentityFor(analysis, backend), identity, analysis)
      if (generation.current === token) setState({ status: 'ready', identity, analysis })
    } catch (error) {
      if (controller.signal.aborted || generation.current !== token) return
      const failure = error instanceof AnalysisClientError ? error
        : new AnalysisClientError('analysis_failed', 'Article analysis could not be completed.')
      setState({ status: 'error', identity, code: failure.code, message: failure.message })
    } finally {
      if (active.current?.controller === controller) active.current = null
    }
  }, [document, identity, content.status])

  return { document, state: identity && 'identity' in state && state.identity === identity ? state :
    state.status === 'error' && !state.identity ? state : idle, analyze }
}
