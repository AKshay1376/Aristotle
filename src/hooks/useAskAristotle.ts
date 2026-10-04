import { useCallback, useEffect, useReducer, useRef } from 'react'
import type { VideoAnalysisState } from '../ai/types'
import { requestAnswer } from '../ask/client'
import { emptyConversation, conversationReducer } from '../ask/conversation'
import { getAskContext, getSourceIdentity, type AskContext } from '../ask/context'
import type { AskSource, ChatMessage } from '../ask/types'
import type { CurrentPage } from '../lib/currentPage'
import type { PageContentState } from '../types/pageContent'
import type { YouTubeTranscriptState } from '../types/youtube'
import type { ArticleAnalysisState } from '../article/types'
import type { XAnalysisState } from '../x/types'
import type { ProductAnalysisState } from '../shopping/types'
import type { ComparisonState } from '../shopping/comparison/types'
import type { TrackingRecord } from '../shopping/tracking/types'
import { answerPriceHistory } from '../shopping/tracking/answers'
import { answerRecommendations } from '../shopping/recommendations/answers'
import type { ProductRecommendationResult } from '../shopping/recommendations/types'
import { onStorageScopeChange } from '../cloud/scope'
import { searchMemory } from '../memory/client'
import { projectMemory, type AskProjectContext } from '../ask/projectContext'
import type { SavedInsight } from '../saved/types'
import { selectRelevantSavedInsights } from '../apply/retrieval'
import { formatTimestamp } from '../ai/chunking'
import { askContextPackage, contextIdentity, type ResolvedAristotleContext } from '../context/model'
import { parseEmailClassifications } from '../skills/gmail/classification'
import type { ReasoningMode } from '../multiSource/types'

type ActiveRequest = { id: string; sourceKey: string; contextToken?: object; controller: AbortController }

export function useAskAristotle(
  page: CurrentPage,
  content: PageContentState,
  transcript: YouTubeTranscriptState,
  analysis: VideoAnalysisState,
  articleAnalysis?: ArticleAnalysisState,
  xAnalysis?: XAnalysisState,
  productAnalysis?: ProductAnalysisState,
  comparison?: ComparisonState,
  trackingRecord?: TrackingRecord,
  recommendations?: ProductRecommendationResult,
  selectedRecommendationUrls?: string[],
  projectOptions?: { context?: AskProjectContext; key: string; memoryAvailable: boolean; savedInsights?: SavedInsight[] },
  trayContext?: ResolvedAristotleContext,
): { messages: ChatMessage[]; status: 'idle' | 'waiting' | 'thinking'; error?: string;
  ask: (question: string, sourceOnly?: boolean, sourceOverride?: AskSource, skillId?: string, reasoningMode?:ReasoningMode,
    unavailableSourceIds?:string[]) => void;
  restore: (messages: ChatMessage[]) => void } {
  const projectKey = projectOptions?.context ? `|project:${projectOptions.key}` : ''
  const sourceKey = getSourceIdentity(page, content) + (trayContext ? `|context:${contextIdentity(trayContext)}` : '') + projectKey
  const pageContext = getAskContext(page, content, transcript, analysis, articleAnalysis, xAnalysis, productAnalysis, comparison)
  const packageForAsk = trayContext ? askContextPackage(trayContext) : undefined
  const attachedCount = (packageForAsk?.selections.length ?? 0) + (packageForAsk?.manualSources.length ?? 0) +
    (packageForAsk?.memoryItems.length ?? 0) + (packageForAsk?.recentSessions?.length ?? 0)
  const context: AskContext = trayContext?.includeCurrentSource === false ?
    attachedCount || projectOptions?.context ? { status: 'ready', source: { kind: 'context' } } :
      { status: 'unavailable', message: 'Enable Current source or add context before asking.' } : pageContext
  const contextToken = trayContext?.includeCurrentSource === false ? undefined : (page.pageType === 'youtube_video'
    ? transcript.status === 'ready' ? transcript.transcript : undefined
    : content.status === 'ready' ? content.content : undefined)
  const [state, dispatch] = useReducer(conversationReducer, sourceKey, emptyConversation)
  const activeRef = useRef<ActiveRequest | null>(null)
  const latestRef = useRef({ sourceKey, contextToken })
  latestRef.current = { sourceKey, contextToken }

  useEffect(() => {
    const active = activeRef.current
    if (active && (active.sourceKey !== sourceKey || active.contextToken !== contextToken)) {
      active.controller.abort()
      activeRef.current = null
      if (active.sourceKey === sourceKey) {
        dispatch({ type: 'fail', sourceKey, id: active.id, message: 'The page changed while Aristotle was answering. Ask again with the current content.' })
      }
    }
    const initialPageKey = (() => { try { const url = new URL(page.url); url.hash = ''; return `webpage:${url.href}` } catch { return '' } })()
    const preservePending = page.pageType === 'ecommerce_product' && context.status === 'ready' &&
      state.sourceKey === initialPageKey + (trayContext ? `|context:${contextIdentity(trayContext)}` : '') + projectKey &&
      Boolean(content.content?.shopping?.product)
    dispatch({ type: 'scope', sourceKey, preservePending })
  }, [sourceKey, contextToken])

  useEffect(() => {
    if (state.sourceKey !== sourceKey || state.activeId || activeRef.current) return
    const next = state.pending[0]
    if (!next) return
    const eligibleCount=attachedCount+Number(Boolean(projectOptions?.context))+
      Number(trayContext?.includeCurrentSource!==false&&pageContext.status==='ready')
    const reasoningMode=!next.sourceOnly ? next.reasoningMode||
      (eligibleCount>=2?'synthesize' as const:undefined):undefined
    const currentUnavailable=trayContext?.includeCurrentSource!==false&&!next.sourceOverride&&pageContext.status==='unavailable'
    const activeContext: AskContext = next.sourceOverride ? { status: 'ready', source: next.sourceOverride } : next.sourceOnly ? pageContext :
      reasoningMode&&currentUnavailable&&attachedCount+Number(Boolean(projectOptions?.context))>=1 ?
        {status:'ready',source:{kind:'context'}} : context
    if (activeContext.status === 'waiting') return
    if (activeContext.status === 'unavailable') {
      dispatch({ type: 'fail', sourceKey, id: next.id, message: activeContext.message })
      return
    }
    const localAnswer = (!projectOptions?.context || next.sourceOnly) && (next.sourceOnly || !attachedCount) && activeContext.source.kind === 'product' ?
      answerRecommendations(next.question, recommendations, selectedRecommendationUrls) ?? answerPriceHistory(next.question, trackingRecord,
        comparison?.status === 'ready' ? comparison.comparison : undefined) : undefined
    if (localAnswer) {
      dispatch({ type: 'start', sourceKey, id: next.id })
      dispatch({ type: 'complete', sourceKey, id: next.id, answer: { content: localAnswer, timestamps: [] } })
      return
    }
    const controller = new AbortController()
    const active: ActiveRequest = { id: next.id, sourceKey, contextToken, controller }
    activeRef.current = active
    dispatch({ type: 'start', sourceKey, id: next.id })
    const index = state.messages.findIndex((message) => message.id === next.id)
    const history = (next.sourceOnly ? [] : state.messages.slice(0, index < 0 ? 0 : index).slice(-6))
      .map(({ role, content }) => ({ role, content: content.slice(0, 1000) }))
    const send = async () => {
      let projectContext = next.sourceOnly ? undefined : projectOptions?.context
      if (projectContext && projectOptions?.savedInsights) {
        projectContext = { ...projectContext, savedKnowledge: selectRelevantSavedInsights(projectContext.project,
          trayContext?.includeCurrentSource === false ? next.question : `${next.question} ${page.title}`,
          projectOptions.savedInsights) }
      }
      if (projectContext && projectOptions?.memoryAvailable) {
        try {
          const hits = await searchMemory({ query: next.question, projectId: projectContext.project.id, limit: 4 }, controller.signal)
          const memory = projectMemory(hits, projectContext.project.id)
          projectContext = { ...projectContext, memory, memoryStatus: memory.length ? 'included' : 'no_matches' }
        } catch {
          // Memory is optional; show its unavailability on this answer instead of claiming it was used.
          projectContext = { ...projectContext, memory: [], memoryStatus: 'unavailable' }
        }
      }
      if (controller.signal.aborted || activeRef.current !== active) return undefined
      const answer = await requestAnswer({ question: next.question, source: activeContext.source, history, projectContext,
        ...(!next.sourceOnly && packageForAsk && attachedCount ? { contextPackage: packageForAsk } : {}),
        ...(reasoningMode?{reasoningMode}:{}),
        ...(reasoningMode&&(currentUnavailable||next.unavailableSourceIds?.length)?
          {unavailableSourceIds:next.unavailableSourceIds||['current']}:{}),
      }, controller.signal)
      const emailClassifications = next.skillId === 'gmail.classify' ? parseEmailClassifications(answer.content) : undefined
      if (next.skillId === 'gmail.classify' && !emailClassifications)
        throw new Error('Aristotle could not validate the email classifications. Try again.')
      const selected = !next.sourceOnly && packageForAsk?.selections.length === 1 ? packageForAsk.selections[0] : undefined
      if (selected && activeContext.source.kind === 'context') {
        answer.timestamps = selected.timestampSeconds !== undefined ? [{ seconds: selected.timestampSeconds, label: formatTimestamp(selected.timestampSeconds) }] : []
        answer.posts = selected.postId ? [{ id: selected.postId,label: 'Selected post' }] : []
      }
      return { ...answer, ...(emailClassifications ? { emailClassifications } : {}),
        ...(projectContext ? { projectName: projectContext.project.name, projectMemoryStatus: projectContext.memoryStatus } : {}) }
    }
    void send()
      .then((answer) => {
        if (!answer || activeRef.current !== active || latestRef.current.sourceKey !== sourceKey ||
          latestRef.current.contextToken !== contextToken) return
        activeRef.current = null
        dispatch({ type: 'complete', sourceKey, id: next.id, answer })
      })
      .catch((error: unknown) => {
        if (activeRef.current !== active || controller.signal.aborted) return
        activeRef.current = null
        dispatch({ type: 'fail', sourceKey, id: next.id,
          message: error instanceof Error ? error.message : 'Aristotle could not answer this question.' })
      })
  }, [state, sourceKey, context, pageContext, contextToken, trackingRecord, comparison, recommendations, selectedRecommendationUrls])

  useEffect(() => () => { activeRef.current?.controller.abort() }, [])
  useEffect(() => onStorageScopeChange(() => {
    activeRef.current?.controller.abort()
    activeRef.current = null
    dispatch({ type: 'reset', sourceKey: latestRef.current.sourceKey })
  }), [])

  const ask = useCallback((question: string, sourceOnly = false, sourceOverride?: AskSource, skillId?: string,
    reasoningMode?:ReasoningMode,unavailableSourceIds?:string[]) => {
    const trimmed = question.trim()
    if (!trimmed) return
    dispatch({ type: 'enqueue', sourceKey, id: crypto.randomUUID(), question: trimmed, ...(sourceOnly ? { sourceOnly: true } : {}),
      ...(sourceOverride ? { sourceOverride } : {}), ...(skillId ? { skillId } : {}),
      ...(reasoningMode?{reasoningMode}:{}),...(unavailableSourceIds?.length?{unavailableSourceIds}:{}) })
  }, [sourceKey])
  const restore = useCallback((messages: ChatMessage[]) => {
    activeRef.current?.controller.abort()
    activeRef.current=null
    dispatch({type:'restore',sourceKey,messages})
  },[sourceKey])

  const visible = state.sourceKey === sourceKey ? state : emptyConversation(sourceKey)
  return {
    messages: visible.messages,
    status: visible.activeId ? 'thinking' : visible.pending.length ?
      (visible.pending[0]?.sourceOverride ? 'ready' : visible.pending[0]?.sourceOnly ? pageContext.status : context.status) === 'waiting' ? 'waiting' : 'thinking' : 'idle',
    error: visible.error,
    ask,
    restore,
  }
}
