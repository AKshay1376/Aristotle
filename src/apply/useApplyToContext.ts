import { useCallback, useEffect, useRef, useState } from 'react'
import { getSourceIdentity } from '../ask/context'
import type { CurrentPage } from '../lib/currentPage'
import type { PageContentState } from '../types/pageContent'
import type { YouTubeTranscriptState } from '../types/youtube'
import { requestApply } from './client'
import { captureStorageScope, onStorageScopeChange } from '../cloud/scope'
import type { AppliedContextResult, ApplyRequest } from './types'

type ApplyState =
  | { status: 'idle'; sourceKey?: string; token?: object; independent?: boolean }
  | { status: 'loading'; sourceKey: string; token?: object; independent?: boolean; projectName: string }
  | { status: 'ready'; sourceKey: string; token?: object; independent?: boolean; projectName: string; result: AppliedContextResult }
  | { status: 'error'; sourceKey: string; token?: object; independent?: boolean; message: string }

const idle: ApplyState = { status: 'idle' }

export function useApplyToContext(page: CurrentPage, content: PageContentState, transcript: YouTubeTranscriptState,
  onComplete?: (request: ApplyRequest, result: AppliedContextResult) => void) {
  const sourceKey = getSourceIdentity(page, content)
  const token = page.pageType === 'youtube_video'
    ? transcript.status === 'ready' ? transcript.transcript : undefined
    : content.status === 'ready' ? content.content : undefined
  const [state, setState] = useState<ApplyState>(idle)
  const active = useRef<{ controller: AbortController; key: string; sourceKey: string; independent: boolean } | null>(null)
  const completed = useRef<{ key: string; sourceKey: string; independent: boolean; result: AppliedContextResult } | null>(null)
  const latest = useRef({ sourceKey, token })
  latest.current = { sourceKey, token }
  const onCompleteRef = useRef(onComplete)
  onCompleteRef.current = onComplete

  useEffect(() => {
    // Captured passages are immutable evidence, independent of later full-page extraction.
    if (active.current ? active.current.independent && active.current.sourceKey === sourceKey :
      completed.current?.independent && completed.current.sourceKey === sourceKey) return
    active.current?.controller.abort()
    active.current = null
    completed.current = null
    setState(current => current.independent && current.sourceKey === sourceKey ? current : idle)
  }, [sourceKey, token])
  useEffect(() => () => active.current?.controller.abort(), [])
  useEffect(() => onStorageScopeChange(() => {
    active.current?.controller.abort()
    active.current = null
    completed.current = null
    setState(idle)
  }), [])

  const run = useCallback(async (request: ApplyRequest, projectName: string) => {
    const independent = request.source.sourceId.startsWith('selection:')
    const scope = captureStorageScope()
    const key = `${sourceKey}|${JSON.stringify(request)}`
    if (active.current?.key === key) return
    if (completed.current?.key === key) {
      setState({ status: 'ready', sourceKey, token, independent, projectName, result: completed.current.result })
      return
    }
    active.current?.controller.abort()
    const controller = new AbortController()
    const current = { controller, key, sourceKey, independent }
    active.current = current
    setState({ status: 'loading', sourceKey, token, independent, projectName })
    try {
      const result = await requestApply(request, controller.signal)
      if (scope.isCurrent() && active.current === current && latest.current.sourceKey === sourceKey && (independent || latest.current.token === token)) {
        completed.current = { key, sourceKey, independent, result }
        setState({ status: 'ready', sourceKey, token, independent, projectName, result })
        onCompleteRef.current?.(request, result)
      }
    } catch (error) {
      if (active.current === current && !controller.signal.aborted && latest.current.sourceKey === sourceKey && (independent || latest.current.token === token)) {
        setState({ status: 'error', sourceKey, token, independent,
          message: error instanceof Error ? error.message : 'Aristotle could not apply this source.' })
      }
    } finally {
      if (active.current === current) active.current = null
    }
  }, [sourceKey, token])

  const visible = state.sourceKey === sourceKey && (state.independent || state.token === token) ? state : idle
  return { state: visible, run }
}
