import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import Composer from './components/Composer'
import CurrentPageCard from './components/CurrentPageCard'
import Header from './components/Header'
import QuickActions from './components/QuickActions'
import Suggestions from './components/Suggestions'
import StateMessage from './components/StateMessage'
import { useCurrentPage } from './hooks/useCurrentPage'
import { useAskAristotle } from './hooks/useAskAristotle'
import { usePageContent } from './hooks/usePageContent'
import { useYouTubeTranscript } from './hooks/useYouTubeTranscript'
import { useVideoAnalysis } from './hooks/useVideoAnalysis'
import { useArticleAnalysis } from './hooks/useArticleAnalysis'
import { useXAnalysis } from './hooks/useXAnalysis'
import { useProductAnalysis } from './hooks/useProductAnalysis'
import { useProductComparison } from './hooks/useProductComparison'
import { useProductRecommendations } from './hooks/useProductRecommendations'
import { usePriceTracking } from './hooks/usePriceTracking'
import { getYouTubeVideoId } from './youtube/getVideoId'
import { manualSourceDraft, sourceFromCurrentPage } from './saved/create'
import { useSavedInsights } from './saved/useSavedInsights'
import { useProjects } from './projects/useProjects'
import type { ProjectFields } from './projects/types'
import type { AristotleProject } from './projects/types'
import { createApplyRequest, type ApplyTarget } from './apply/create'
import { useApplyToContext } from './apply/useApplyToContext'
import { getAskContext, getSourceIdentity } from './ask/context'
import { useCloud } from './cloud/useCloud'
import CloudAccount from './components/CloudAccount'
import { currentSourcePage } from './app/currentSource'
import { captureStorageScope, onStorageScopeChange } from './cloud/scope'
import { ActiveProjectContext, useActiveProjectContext } from './projects/ActiveProjectContext'
import ProjectContextBar from './components/ProjectContextBar'
import { defaultApplyProject } from './projects/activeProject'
import type { WorkspaceMode } from './workspace/layout'
import type { SelectionCommand } from './selection/types'
import { sameSelectionPage } from './selection/types'
import { groundSelection, selectionDraft, selectionSavedSource, selectionVisualization } from './selection/context'
import ContextTray from './components/ContextTray'
import { scrollToXPost } from './x/scroll'
import { useAristotleContext } from './context/useAristotleContext'
import { addContextSelection, addMemoryContext, addSavedContext, clearTemporaryContext,
  pruneContextForPage, resolveAristotleContext } from './context/model'
import { contextCount } from './context/model'
import type { CommandActions, CommandState, SourceKind } from './commands/registry'
import { appearanceStore } from './appearance/preferenceStore'
import type { GlassIntensity, ThemeId } from './appearance/themes'
import { detectApp } from './skills/detect'
import { availableSkills, suggestedSkills } from './skills/registry'
import { requestAppSource } from './skills/extract'
import type { AristotleSkill, SkillContext } from './skills/types'
import SuggestedSkills from './components/SuggestedSkills'
import { useRecentSessions } from './recents/useRecentSessions'
import { recentSource, type RecentSession } from './recents/model'
import { analysisSnapshot, recentCapture } from './recents/capture'
import type { ExplanationMode } from './knowledge/types'
import type { ReasoningMode } from './multiSource/types'
import { addRecentContext, toggleContextItem, toggleSelectionPin } from './context/model'
import { retryLocalServer } from './ai/serverStatus'
import { useServerStatus } from './ai/useServerStatus'

const AppliedContextView = lazy(() => import('./components/AppliedContextView'))
const ApplyProjectChooser = lazy(() => import('./components/ApplyProjectChooser'))
const Chat = lazy(() => import('./components/DeferredChat'))
const ProjectsView = lazy(() => import('./components/ProjectsView'))
const SavedView = lazy(() => import('./components/SavedView'))
const RecentsView = lazy(() => import('./components/RecentsView'))
const MemoryView = lazy(() => import('./components/MemoryView'))
const TrackingView = lazy(() => import('./components/TrackingView'))
const VideoAnalysis = lazy(() => import('./components/VideoAnalysis'))
const ArticleAnalysis = lazy(() => import('./components/ArticleAnalysis'))
const XAnalysis = lazy(() => import('./components/XAnalysis'))
const ProductAnalysis = lazy(() => import('./components/ProductAnalysis'))
const ProductComparison = lazy(() => import('./components/ProductComparison'))
const ProductAlternatives = lazy(() => import('./components/ProductAlternatives'))
const ProductTracking = lazy(() => import('./components/ProductTracking'))
const KnowledgeExplanation = lazy(() => import('./components/DeferredKnowledgeExplanation'))
const CommandPalette = lazy(() => import('./components/CommandPalette'))
const RestoredSessionView = lazy(() => import('./components/RestoredSessionView'))

const reasoningQuestion:Record<ReasoningMode,string>={
  synthesize:'Synthesize the enabled sources. Identify shared themes, important differences, and source-specific evidence.',
  compare:'Compare the enabled sources. Show agreements, disagreements, and gaps in evidence.',
  agreements:'What do the enabled sources agree on? Distinguish full from partial agreement.',
  disagreements:'Where do the enabled sources disagree? Attribute each position and explain uncertainty.',
  patterns:'What patterns repeat across the enabled sources? Cite the sources for each pattern.',
  action_plan:'Create an action plan grounded in the enabled sources. Flag conflicts and uncertain steps.',
}

export default function App({ hostTabId, workspaceMode, selectionCommand, paletteRequest }: {
  hostTabId?: number; workspaceMode?: WorkspaceMode; selectionCommand?: SelectionCommand | null; paletteRequest?: number
} = {}) {
  const contextStore = useAristotleContext()
  const contextState = contextStore.state
  const setContextState = contextStore.setState
  const [selectionVisual, setSelectionVisual] = useState(false)
  const handledSelection = useRef<string>('')
  const [draft, setDraft] = useState('')
  const [notice, setNotice] = useState('')
  const [alternativesOpen, setAlternativesOpen] = useState(false)
  const [shoppingTool, setShoppingTool] = useState<'understand' | 'compare' | 'alternatives' | 'track'>('understand')
  const [selectedRecommendationUrls, setSelectedRecommendationUrls] = useState<string[]>([])
  const [view, setView] = useState<'current' | 'recents' | 'saved' | 'projects' | 'tracking' | 'memory'>('current')
  const [selectedProjectId, setSelectedProjectId] = useState<string>()
  const [projectCreateMode, setProjectCreateMode] = useState(false)
  const [pendingInsightId, setPendingInsightId] = useState<string>()
  const [applyTarget, setApplyTarget] = useState<ApplyTarget>()
  const [pendingApplyTarget, setPendingApplyTarget] = useState<ApplyTarget>()
  const [applyError, setApplyError] = useState('')
  const [projectVisual, setProjectVisual] = useState(false)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [contextTrayRequest, setContextTrayRequest] = useState(0)
  const [settingsRequest, setSettingsRequest] = useState(0)
  const [selectedSkillId, setSelectedSkillId] = useState<string>()
  const [skillInstruction, setSkillInstruction] = useState('')
  const [skillBusy, setSkillBusy] = useState(false)
  const [recentTitle, setRecentTitle] = useState<string>()
  const [lastSkillId, setLastSkillId] = useState<string>()
  const [visualMode, setVisualMode] = useState<ExplanationMode>()
  const [restoredSession, setRestoredSession] = useState<RecentSession>()
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const appRef = useRef<HTMLDivElement>(null)
  const applyChooserRef = useRef<HTMLDivElement>(null)
  const detectedPage = useCurrentPage(hostTabId)
  const pageContent = usePageContent(detectedPage)
  const currentPage = currentSourcePage(detectedPage, pageContent)
  const detectedApp = detectApp(currentPage, pageContent)
  const latestPageUrl = useRef(currentPage.url); latestPageUrl.current = currentPage.url
  const selectedContext = selectionCommand === null ? undefined :
    [...contextState.selections].reverse().find(s => sameSelectionPage(s.pageUrl ?? s.url,currentPage.url))
  const youtubeTranscript = useYouTubeTranscript(currentPage)
  const videoAnalysis = useVideoAnalysis(currentPage, pageContent, youtubeTranscript)
  const articleAnalysis = useArticleAnalysis(currentPage, pageContent)
  const xAnalysis = useXAnalysis(currentPage, pageContent)
  const productAnalysis = useProductAnalysis(currentPage, pageContent)
  const productComparison = useProductComparison(productAnalysis.document)
  const productRecommendations = useProductRecommendations(productAnalysis.document)
  const cloud = useCloud()
  const localServerStatus = useServerStatus()
  const tracking = usePriceTracking(cloud.userId)
  const currentTracked = tracking.forProduct(productAnalysis.document)
  const saved = useSavedInsights()
  const resolvedContext = resolveAristotleContext(contextState, saved.insights)
  const projects = useProjects()
  const activeProject = useActiveProjectContext(projects.projects, projects.status === 'ready', saved.insights,
    (pageContent.content?.url === currentPage.url ? pageContent.content.mainText : undefined) || currentPage.title, cloud.memoryStatus, cloud.userId)
  const useProjectContext = Boolean(activeProject.projectId && contextState.includeProjectContext)
  const setUseProjectContext = (enabled: boolean) => contextStore.setPreference({ includeProjectContext: enabled })
  const askProject = useProjectContext && activeProject.project ? {
    project: { id: activeProject.project.id, name: activeProject.project.name, description: activeProject.project.description,
      type: activeProject.project.type, goals: activeProject.goals, context: activeProject.context },
    savedKnowledge: activeProject.relevantSavedKnowledge, memory: [], memoryStatus: 'unavailable' as const,
  } : undefined
  const chat = useAskAristotle(currentPage, pageContent, youtubeTranscript, videoAnalysis.state, articleAnalysis.state,
    xAnalysis.state, productAnalysis.state, productComparison.state, currentTracked[0],
    productRecommendations.state.status === 'ready' ? productRecommendations.state.result : undefined,
    selectedRecommendationUrls, { context: askProject, key: JSON.stringify([askProject?.project ?? null,
      askProject ? saved.insights.filter((i) => i.projectIds?.includes(askProject.project.id)).map((i) => [i.id, i.updatedAt || i.createdAt]) : []]),
      savedInsights: saved.insights, memoryAvailable: false }, resolvedContext)
  const recentBase = recentSource(currentPage,detectedApp,pageContent)
  const recent = useRecentSessions(recentBase ? recentCapture(recentBase,{
    messages:chat.messages,context:contextState,
    project:activeProject.project ? {id:activeProject.project.id,name:activeProject.project.name}:undefined,
    analysis:analysisSnapshot(recentBase.app,videoAnalysis.state,articleAnalysis.state,xAnalysis.state,productAnalysis.state,recentTitle||recentBase.title),
    visualMode,skillId:lastSkillId,titleOverride:recentTitle}) : undefined)
  const recentMarkRef = useRef(recent.mark);recentMarkRef.current=recent.mark
  useEffect(()=>{
    const onMode=(event:Event)=>{const mode=(event as CustomEvent<ExplanationMode>).detail
      setVisualMode(mode);recentMarkRef.current('Visualize')}
    window.addEventListener('ARISTOTLE_VISUAL_MODE_CHANGED',onMode)
    return()=>window.removeEventListener('ARISTOTLE_VISUAL_MODE_CHANGED',onMode)
  },[])
  const apply = useApplyToContext(currentPage, pageContent, youtubeTranscript, (request, result) => {
    void cloud.saveApplied({ id: crypto.randomUUID(), projectId: request.projectId,
      source: request.source, result, createdAt: Date.now() })
  })
  const source = sourceFromCurrentPage(currentPage, pageContent)
  const sourceKey = getSourceIdentity(currentPage, pageContent)
  const traySource = getAskContext(currentPage, pageContent, youtubeTranscript, videoAnalysis.state,
    articleAnalysis.state, xAnalysis.state, productAnalysis.state, productComparison.state)
  const sourceReadyForReason=traySource.status==='ready'||
    ((detectedApp.app==='gmail'||detectedApp.app==='github')&&currentPage.status==='connected')
  useEffect(() => { if (paletteRequest) setPaletteOpen(true) }, [paletteRequest])

  useEffect(() => onStorageScopeChange(() => {
    setDraft(''); setNotice(''); setSelectedProjectId(undefined); setSelectionVisual(false)
    setPendingInsightId(undefined); setApplyTarget(undefined)
    setPendingApplyTarget(undefined); setApplyError(''); setProjectCreateMode(false)
    pendingSelectionQuestion.current = undefined; pendingPageSummary.current = false
  }), [])

  useEffect(() => {
    setAlternativesOpen(false)
    setShoppingTool('understand')
    setSelectedRecommendationUrls([])
    setApplyTarget(undefined)
    setPendingApplyTarget(undefined)
    setApplyError('')
    setProjectVisual(false)
    setSelectedSkillId(undefined); setSkillInstruction(''); setSkillBusy(false)
    setRecentTitle(undefined);setLastSkillId(undefined);setVisualMode(undefined)
  }, [sourceKey])

  const focusComposer = () => inputRef.current?.focus()
  const focusCurrentComposer = () => { setView('current'); requestAnimationFrame(() => inputRef.current?.focus()) }
  const findInApp = <T extends Element>(selector: string): T | null =>
    appRef.current?.querySelector<T>(selector) ?? null
  const pendingSelectionQuestion = useRef<string | undefined>(undefined)
  const pendingPageSummary = useRef(false)
  useEffect(() => {
    setContextState(current => pruneContextForPage(current,currentPage.url))
    setSelectionVisual(false); pendingSelectionQuestion.current = undefined; pendingPageSummary.current = false
  }, [currentPage.url])
  useEffect(() => {
    const product = pageContent.status === 'ready' && pageContent.content?.url === currentPage.url ? pageContent.content.shopping?.product : undefined
    if (selectedContext?.productId && product && selectedContext.productId !== product.sourceId) {
      setContextState(current => ({ ...current, selections: [] })); setSelectionVisual(false); pendingSelectionQuestion.current = undefined
    }
  }, [pageContent,selectedContext,currentPage.url])
  useEffect(() => {
    if (selectionCommand === null) { setContextState(current => ({ ...current, selections: [] })); setSelectionVisual(false); pendingSelectionQuestion.current = undefined; return }
    if (!selectionCommand || !sameSelectionPage(selectionCommand.context.pageUrl ?? selectionCommand.context.url,currentPage.url) ||
      handledSelection.current === selectionCommand.context.id) return
    if (selectionCommand.action === 'apply' && !activeProject.ready) return
    handledSelection.current = selectionCommand.context.id
    pendingSelectionQuestion.current = undefined; pendingPageSummary.current = false
    const captured = groundSelection(selectionCommand.context, pageContent,
      youtubeTranscript.status === 'ready' && youtubeTranscript.videoId === selectionCommand.context.videoId ? youtubeTranscript.transcript.segments : undefined)
    setContextState(current => addContextSelection(current,captured,selectionCommand.action === 'add_to_context'))
    recent.mark('Context')
    setView('current'); setNotice(''); setSelectionVisual(selectionCommand.action === 'visualize')
    if (selectionCommand.action === 'save') {
      const scope = captureStorageScope()
      void saved.save(selectionDraft(captured)).then(result => {
        if (scope.isCurrent() && handledSelection.current === captured.id && sameSelectionPage(captured.pageUrl ?? captured.url,latestPageUrl.current))
          setNotice(result ? result.created ? '✓ Saved to Aristotle' : 'Already saved.' : 'Could not save selected text.')
      })
    } else if (selectionCommand.action === 'apply') openApplyChooser({ kind: 'selection', context: captured })
    else if (selectionCommand.action === 'explain') pendingSelectionQuestion.current = 'Explain this selected text in context.'
    else if (selectionCommand.action === 'simplify') pendingSelectionQuestion.current = 'Simplify this selected text in easier language while preserving its technical meaning and claims.'
    requestAnimationFrame(focusComposer)
  }, [selectionCommand,currentPage.url,activeProject.ready])
  useEffect(() => {
    if (selectedContext && pendingSelectionQuestion.current) {
      const question = pendingSelectionQuestion.current; pendingSelectionQuestion.current = undefined; chat.ask(question)
    }
    if (!selectedContext && pendingPageSummary.current) { pendingPageSummary.current = false; void askCurrent('Summarize this page',true) }
  }, [selectedContext])

  const askCurrent = async (question: string, sourceOnly = false) => {
    if ((detectedApp.app === 'gmail' || detectedApp.app === 'github') && contextState.includeCurrentSource) {
      const url = currentPage.url
      try {
        const appSource = await requestAppSource(currentPage.tabId, detectedApp, url)
        if (latestPageUrl.current === url) {recent.mark('Ask');setRecentTitle(appSource.title)
          const multi=contextCount(resolvedContext,sourceReadyForReason,activeProject.projectId)>=2
          chat.ask(question,!multi,appSource,undefined,multi?'synthesize':undefined)}
      } catch (error) {
        if (latestPageUrl.current === url) setNotice(error instanceof Error ? error.message : 'Aristotle could not reliably read this view.')
      }
      return
    }
    recent.mark('Ask');chat.ask(question, sourceOnly)
  }
  const sendMessage = () => {
    const text = draft.trim()
    if (!text) return
    void askCurrent(text)
    setDraft('')
    setNotice('')
    focusComposer()
  }
  const runReasoning=(mode:ReasoningMode)=>{
    if(contextCount(resolvedContext,sourceReadyForReason,activeProject.projectId)<2){
      setNotice('Enable at least two context sources to reason across.');return
    }
    setView('current');setNotice('');recent.mark('Synthesize')
    const question=reasoningQuestion[mode]
    if(contextState.includeCurrentSource&&(detectedApp.app==='gmail'||detectedApp.app==='github')){
      const url=currentPage.url
      void requestAppSource(currentPage.tabId,detectedApp,url).then(appSource=>{
        if(latestPageUrl.current===url){setRecentTitle(appSource.title);chat.ask(question,false,appSource,undefined,mode)}
      }).catch(()=>{if(latestPageUrl.current===url){
        setNotice('Current app view unavailable; Aristotle will use the other enabled sources.')
        chat.ask(question,false,{kind:'context'},undefined,mode,['current'])
      }})
    }else chat.ask(question,false,undefined,undefined,mode)
  }

  const summarize = () => {
    setNotice('')
    setContextState(clearTemporaryContext); setSelectionVisual(false)
    pendingSelectionQuestion.current = undefined
    if (currentPage.status === 'connected') recent.mark('Understand')
    if (currentPage.status !== 'connected') {
      setNotice('Page unavailable. Open a website to use Aristotle.')
    } else if (currentPage.pageType === 'youtube_video') {
      void videoAnalysis.analyze()
    } else if (currentPage.pageType === 'article') {
      if (!articleAnalysis.document) setNotice(pageContent.status === 'loading'
        ? 'Article content is still loading. Try again shortly.' : 'Article content unavailable.')
      else void articleAnalysis.analyze()
    } else if (currentPage.pageType === 'x_post' || currentPage.pageType === 'x_thread') {
      if (!xAnalysis.document) setNotice(pageContent.status === 'loading'
        ? 'X post is still loading. Try again shortly.' : 'X post content unavailable.')
      else void xAnalysis.analyze()
    } else if (currentPage.pageType === 'ecommerce_product') {
      if (!productAnalysis.document) setNotice('Product details are still loading. Try again shortly.')
      else { setShoppingTool('understand'); void productAnalysis.analyze() }
    } else if (currentPage.pageType === 'ecommerce_listing' || currentPage.pageType === 'ecommerce_search' ||
      currentPage.pageType === 'ecommerce_other' || currentPage.pageType === 'ecommerce') {
      setNotice('Open an individual product to analyze it.')
    } else if (currentPage.pageType === 'x_feed' || currentPage.pageType === 'x_profile' || currentPage.pageType === 'x') {
      setNotice('Open an individual X post to analyze it.')
    } else {
      if (selectedContext) pendingPageSummary.current = true
      else void askCurrent('Summarize this page', true)
    }
  }

  const saveCurrentPage = async () => {
    if (!source) {
      setNotice('Page unavailable. Open a website to save it.')
      return
    }
    const result = await saved.save(manualSourceDraft(source, pageContent, videoAnalysis.state))
    if(result)recent.mark('Save')
    setNotice(result ? result.created ? 'Saved to Aristotle.' : 'Already saved.' : 'Could not save this page.')
  }

  const openApplyChooser = (target: ApplyTarget, chooseAnother = false, visual = false) => {
    if (!source && target.kind !== 'selection') { setNotice('Open a supported webpage or video to use Apply.'); return }
    setProjectVisual(visual)
    const preferred = defaultApplyProject(activeProject.project, chooseAnother)
    if (preferred) { applyToProject(target, preferred); return }
    setApplyTarget(target)
    setApplyError('')
    requestAnimationFrame(() => applyChooserRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }))
  }

  const applyToProject = (target: ApplyTarget, project: AristotleProject) => {
    try {
      const request = createApplyRequest(target, project, currentPage, pageContent, youtubeTranscript,
        videoAnalysis.state, saved.insights, productComparison.state)
      setApplyTarget(undefined)
      setApplyError('')
      void apply.run(request, project.name)
      recent.mark('Apply')
    } catch (error) {
      setApplyError(error instanceof Error ? error.message : 'Could not prepare this Apply request.')
      setApplyTarget(target)
    }
  }

  const createProjectForApply = () => {
    if (!applyTarget) return
    setPendingApplyTarget(applyTarget)
    setApplyTarget(undefined)
    setPendingInsightId(undefined)
    setSelectedProjectId(undefined)
    setProjectCreateMode(true)
    setView('projects')
  }

  const startProjectForInsight = (insightId: string) => {
    setPendingInsightId(insightId)
    setSelectedProjectId(undefined)
    setProjectCreateMode(true)
    setView('projects')
  }

  const showProjectCreation = (enabled: boolean) => {
    setProjectCreateMode(enabled)
    if (!enabled) { setPendingInsightId(undefined); setPendingApplyTarget(undefined) }
  }

  const createProject = async (fields: ProjectFields) => {
    const project = await projects.create(fields)
    if (!project) return false
    setProjectCreateMode(false)
    setSelectedProjectId(project.id)
    if (pendingInsightId) {
      await saved.assignProject(pendingInsightId, project.id, true)
      setPendingInsightId(undefined)
    }
    if (pendingApplyTarget) {
      setPendingApplyTarget(undefined)
      setView('current')
      applyToProject(pendingApplyTarget, project)
    }
    return true
  }

  const updateProject = async (id: string, fields: ProjectFields) => Boolean(await projects.update(id, fields))

  const commandSourceKind: SourceKind = currentPage.pageType === 'youtube_video' ? 'youtube' :
    currentPage.pageType === 'article' ? 'article' :
      currentPage.pageType === 'x_post' || currentPage.pageType === 'x_thread' ? 'x' :
        currentPage.pageType === 'ecommerce_product' ? 'product' :
          currentPage.status === 'connected' ? 'web' : 'unsupported'
  const hasAnalysis = commandSourceKind === 'youtube' ? videoAnalysis.state.status === 'ready' :
    commandSourceKind === 'article' ? articleAnalysis.state.status === 'ready' :
      commandSourceKind === 'x' ? xAnalysis.state.status === 'ready' :
        commandSourceKind === 'product' ? productAnalysis.state.status === 'ready' : false
  const skillContext: SkillContext = { detectedApp, sourceReady: currentPage.status === 'connected',
    hasAnalysis, hasSelection: Boolean(selectedContext), hasProject: Boolean(activeProject.projectId),
    productReady: Boolean(productAnalysis.document), trackReady: Boolean(productAnalysis.document?.price),
    currentSource: currentPage.status === 'connected' ? { url: currentPage.url, title: currentPage.title } : undefined,
    selection: selectedContext?.text, activeProject: activeProject.project ? {
      id: activeProject.project.id, name: activeProject.project.name } : undefined,
    contextTray: { includeCurrentSource: contextState.includeCurrentSource,
      attachedCount: contextCount(resolvedContext, traySource.status === 'ready', activeProject.projectId) },
    analysis: { kind: commandSourceKind, ready: hasAnalysis }, userInstruction: skillInstruction }
  const skills = availableSkills(skillContext)
  const selectedSkill = skills.find(skill => skill.id === selectedSkillId)
  const commandState: CommandState = { sourceKind: commandSourceKind, sourceReady: currentPage.status === 'connected',
    hasSelection: Boolean(selectedContext), hasTemporaryContext: contextState.selections.length > 0,
    hasProject: Boolean(activeProject.projectId), projectCount: projects.projects.length, hasAnalysis,
    hasTimeline: commandSourceKind === 'youtube' && videoAnalysis.state.status === 'ready' &&
      [...videoAnalysis.state.analysis.keyIdeas,...videoAnalysis.state.analysis.frameworks,
        ...videoAnalysis.state.analysis.claims,...videoAnalysis.state.analysis.actionItems,
        ...videoAnalysis.state.analysis.highlights].some(item => item.timestamp !== undefined),
    hasFramework: commandSourceKind === 'article' && articleAnalysis.state.status === 'ready' &&
      articleAnalysis.state.analysis.frameworks.length > 0,
    hasClaims: commandSourceKind === 'x' && xAnalysis.state.status === 'ready' &&
      xAnalysis.state.analysis.claims.length > 0,
    productReady: commandSourceKind === 'product' && Boolean(productAnalysis.document),
    contextCount: contextCount(resolvedContext, sourceReadyForReason, activeProject.projectId),
    workspaceMode: workspaceMode === 'compact' || workspaceMode === 'expanded' ? workspaceMode : undefined,
    skillContext,recents:recent.sessions.slice(0,10).map(item=>({id:item.id,title:item.title,app:item.app})) }
  const openContextTray = () => { setView('current'); setContextTrayRequest(value => value + 1) }
  const windowCommand = (type: string) => { void chrome.runtime.sendMessage({ type }).catch((error: unknown) =>
    setNotice(error instanceof Error ? error.message : 'Could not change Aristotle window.')) }
  const paletteActions: CommandActions = {
    understand: summarize,
    ask: focusCurrentComposer,
    askSelection: focusCurrentComposer,
    explainSelection: () => { setView('current'); recent.mark('Ask');chat.ask('Explain this selected text in context.') },
    saveSelection: () => { if (selectedContext) void saved.save(selectionDraft(selectedContext)).then(result =>
      setNotice(result ? 'Selected text saved.' : 'Could not save selected text.')) },
    applySelection: () => { if (selectedContext) { setView('current'); openApplyChooser({ kind: 'selection', context: selectedContext }) } },
    addSelection: () => { if (selectedContext) {setContextState(current => addContextSelection(current, selectedContext, true));recent.mark('Context')} },
    visualize: () => { setView('current');recent.mark('Visualize'); if (commandSourceKind === 'product') setShoppingTool('understand'); requestAnimationFrame(() => {
      const picker = findInApp<HTMLSelectElement>('.knowledge-selector select'); picker?.scrollIntoView({ block: 'nearest' }); picker?.focus()
    }) },
    visualMode: mode => { setView('current');setVisualMode(mode);recent.mark('Visualize'); requestAnimationFrame(() => {
      window.dispatchEvent(new CustomEvent('ARISTOTLE_SELECT_VISUAL_MODE', { detail: mode }))
      findInApp<HTMLElement>('.knowledge-explanation')?.scrollIntoView({ block: 'nearest' })
    }) },
    showClaims: () => { setView('current'); requestAnimationFrame(() => {
      const sections = findInApp<HTMLElement>('[aria-label="X analysis"]')?.querySelectorAll<HTMLDetailsElement>('details') ?? []
      const claims = [...sections].find(section => section.querySelector('summary')?.textContent?.trim().startsWith('Claims'))
      if (claims) { claims.open = true; claims.scrollIntoView({ block: 'nearest' }); claims.querySelector('summary')?.focus() }
    }) },
    save: () => { void saveCurrentPage() },
    openContext: openContextTray,
    clearTemporary: () => { setContextState(clearTemporaryContext); setSelectionVisual(false) },
    toggleSource: () => contextStore.setPreference({ includeCurrentSource: !contextState.includeCurrentSource }),
    toggleProject: () => setUseProjectContext(!useProjectContext),
    apply: () => { setView('current'); openApplyChooser({ kind: 'current' }) },
    openMemorySearch: () => { setView('memory'); requestAnimationFrame(() =>
      findInApp<HTMLInputElement>('[aria-label="Search your knowledge"]')?.focus()) },
    navigate: setView,
    settings: () => setSettingsRequest(value => value + 1),
    compare: () => { setView('current'); if (productAnalysis.document) { setShoppingTool('compare'); void productComparison.compare() } },
    alternatives: () => { setView('current'); if (productAnalysis.document) { setShoppingTool('alternatives'); setAlternativesOpen(true) } },
    track: () => { setView('current'); setShoppingTool('track') },
    minimize: () => windowCommand('ARISTOTLE_WORKSPACE_MINIMIZE'),
    expand: () => windowCommand('ARISTOTLE_WORKSPACE_EXPAND_REQUEST'),
    close: () => windowCommand('ARISTOTLE_WORKSPACE_CLOSE'),
    runSkill: id => { setView('current'); setSelectedSkillId(id); setSkillInstruction('') },
    restoreRecent: id => {const session=recent.sessions.find(item=>item.id===id);if(session)void restoreRecentSession(session)},
    reason:runReasoning,
  }
  const runSelectedSkill = async (skill: AristotleSkill) => {
    if (skillBusy) return
    const atSelection = currentPage.url
    const effect = skill.execute(skillContext)
    setNotice('')
    if (effect.kind === 'ask' && effect.appDocument) {
      setSkillBusy(true)
      try {
        const appSource = await requestAppSource(currentPage.tabId, detectedApp, atSelection)
        if (latestPageUrl.current !== atSelection) return
        const sourceWithSelection = skill.id === 'github.explain-selection' && selectedContext && appSource.kind === 'webpage'
          ? { ...appSource, mainText: `User-selected code: ${selectedContext.text.slice(0, 4_000)}\n\n${appSource.mainText}`.slice(0, 30_000) }
          : appSource
        setRecentTitle(appSource.title);setLastSkillId(skill.id);recent.mark('Skill')
        chat.ask(effect.prompt, true, sourceWithSelection, skill.id)
        setSelectedSkillId(undefined)
      } catch (error) { if (latestPageUrl.current === atSelection) setNotice(error instanceof Error ? error.message : 'Aristotle could not reliably read this view.') }
      finally { setSkillBusy(false) }
      return
    }
    recent.mark('Skill');setLastSkillId(skill.id)
    switch (effect.kind) {
      case 'ask': void askCurrent(effect.prompt); break
      case 'understand': summarize(); break
      case 'ask_focus': focusCurrentComposer(); break
      case 'visualize': paletteActions.visualize(); break
      case 'visual_mode': paletteActions.visualMode(effect.mode); break
      case 'save': paletteActions.save(); break
      case 'apply': paletteActions.apply(); break
      case 'add_selection': paletteActions.addSelection(); break
      case 'compare': paletteActions.compare(); break
      case 'alternatives': paletteActions.alternatives(); break
      case 'track': paletteActions.track(); break
    }
    setSelectedSkillId(undefined)
  }
  const saveTheme = (theme: ThemeId) => {
    const store = appearanceStore()
    void store.save({ ...store.getSnapshot(), theme }).catch(() => setNotice('Could not save appearance.'))
  }
  const saveGlass = (glassIntensity: GlassIntensity) => {
    const store = appearanceStore()
    void store.save({ ...store.getSnapshot(), glassIntensity }).catch(() => setNotice('Could not save appearance.'))
  }
  const saveInsight: typeof saved.save = async draft => {
    const result=await saved.save(draft)
    if(result)recent.mark('Save')
    return result
  }
  const restoreRecentSession = async (session:RecentSession) => {
    const selected=await recent.open(session.id)
    if(!selected)return
    setRestoredSession(selected);setView('current');setNotice('')
    const project=projects.projects.find(item=>item.id===selected.activeProjectId)
    await activeProject.select(project?.id||'')
    const context=selected.contextSummary
    if(context){
      contextStore.setPreference({includeCurrentSource:context.includeCurrentSource && selected.sourceKey===recentBase?.sourceKey,
        includeProjectContext:context.includeProjectContext&&Boolean(project)})
      setContextState(current=>({...current,selections:[],pinnedSelectionIds:[],disabledSourceIds:[],includeMemory:context.includeMemory,
        manualSources:context.savedInsightIds.filter(id=>saved.insights.some(item=>item.id===id)).map(id=>({id,kind:'saved_insight' as const,pinned:true as const})),
        recentItems:(context.recentSessionIds||[]).reduce((items,id)=>{
          const found=recent.sessions.find(item=>item.id===id)
          return found?addRecentContext({...current,recentItems:items},found).recentItems:items
        },[] as typeof current.recentItems),
        memoryItems:context.memoryItems.filter(item=>['saved_insight','applied_result','project_context'].includes(item.sourceType))
          .map(item=>({id:item.id,title:item.title,excerpt:item.excerpt,
            sourceType:item.sourceType as 'saved_insight'|'applied_result'|'project_context'}))}))
    }
    if(selected.sourceKey===recentBase?.sourceKey){
      if(selected.askThread?.messages.length)chat.restore(selected.askThread.messages)
      if(selected.visualMode)requestAnimationFrame(()=>window.dispatchEvent(new CustomEvent('ARISTOTLE_SELECT_VISUAL_MODE',{detail:selected.visualMode})))
    }
  }
  const openRecentSource=(session:RecentSession)=>{if(!session.url)return
    void chrome.tabs.create({url:session.url}).catch(()=>setNotice('Could not open this source.'))}

  return (
    <ActiveProjectContext.Provider value={activeProject}><div ref={appRef} data-workspace-mode={workspaceMode} className="app-shell relative flex h-dvh min-h-80 flex-col text-slate-100">
      <div className="sidebar-layout mx-auto flex h-full min-h-0 w-full max-w-lg flex-col">
      <Header onCommand={() => setPaletteOpen(true)} settingsRequest={settingsRequest} />
      <CloudAccount cloud={cloud} />
      {(localServerStatus === 'offline' || localServerStatus === 'checking') &&
        <div role="status" className="ui-feedback ui-feedback-offline mx-3 mt-2 flex shrink-0 items-center justify-between gap-2">
          <span>{localServerStatus === 'checking' ? 'Checking AI server…' : 'AI server offline · Local features remain available.'}</span>
          <button type="button" disabled={localServerStatus === 'checking'} onClick={() => { void retryLocalServer() }}
            className="rounded-md border border-[var(--at-border-interactive)] px-2 py-1 font-medium text-[var(--at-text)] disabled:opacity-50">Retry</button>
        </div>}
      <nav aria-label="Aristotle views" className="panel-nav flex shrink-0 gap-0.5 overflow-x-auto px-3">
        {(['current', 'recents', 'saved', 'projects', 'memory', ...(tracking.items.length || view === 'tracking' ? ['tracking'] as const : [])] as const).map((item) => <button key={item} type="button" onClick={() => setView(item)}
          aria-current={view === item ? 'page' : undefined}
          className={`min-w-[62px] flex-1 whitespace-nowrap border-b-2 px-1 py-2 text-center text-[11px] font-medium transition-colors ${view === item ? 'border-indigo-300 text-indigo-100' : 'border-transparent text-slate-400 hover:text-slate-200'}`}>
          {item === 'current' ? 'Current' : item === 'recents' ? 'Recents' : item === 'saved' ? `Saved${saved.status === 'ready' && saved.insights.length ? ` · ${saved.insights.length}` : ''}` : item === 'projects' ? 'Projects' : item === 'tracking' ? 'Tracking' : 'Memory'}
        </button>)}
      </nav>
      <main className="panel-content min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain px-3.5 py-3">
        {view === 'recents' ? <Suspense fallback={<StateMessage tone="loading">Opening Recents…</StateMessage>}><RecentsView sessions={recent.sessions} loaded={recent.loaded} error={recent.error || (notice.startsWith('Pin limit')?notice:'')}
          onRestore={session=>void restoreRecentSession(session)} onOpenSource={openRecentSource}
          onAddContext={session=>{setContextState(current=>addRecentContext(current,session));recent.mark('Context');setView('current')}}
          onPin={id=>{void recent.pin(id).then(ok=>{if(!ok)setNotice('Pin limit reached. Unpin another session first.')})}}
          onDelete={id=>{void recent.delete(id);if(restoredSession?.id===id)setRestoredSession(undefined)}}
          onClear={()=>{void recent.clear();setRestoredSession(undefined)}} /></Suspense> :
        view === 'saved' ? <Suspense fallback={<StateMessage tone="loading">Opening Saved…</StateMessage>}><SavedView insights={saved.insights} projects={projects.projects} status={saved.status} error={saved.error}
          onRemove={saved.remove} onAssign={saved.assignProject} onNewProject={startProjectForInsight}
          onAddToContext={id => { setContextState(current => addSavedContext(current,id));recent.mark('Context'); setView('current') }}
          currentTabId={currentPage.tabId} currentVideoId={getYouTubeVideoId(currentPage.url)} /></Suspense> :
        view === 'tracking' ? <Suspense fallback={<StateMessage tone="loading">Opening Tracking…</StateMessage>}><TrackingView items={tracking.items} status={tracking.status} error={tracking.error}
          busyId={tracking.busyId} onRefresh={() => void tracking.refresh()}
          onCheck={(id) => void tracking.check(id)} onToggle={(id, enabled) => void tracking.toggle(id, enabled)}
          onDelete={(id) => void tracking.remove(id)} onSaveInsight={saveInsight} isSaved={saved.isSaved} /></Suspense> :
        view === 'memory' ? <Suspense fallback={<StateMessage tone="loading">Opening Memory…</StateMessage>}><MemoryView userId={cloud.userId} configured={cloud.configured} cloudStatus={cloud.status} projects={projects.projects} memoryStatus={cloud.memoryStatus}
          onSave={saved.save} onAddToContext={hit => { setContextState(current => addMemoryContext(current,hit));recent.mark('Context'); setView('current') }} /></Suspense> :
        view === 'projects' ? <Suspense fallback={<StateMessage tone="loading">Opening Projects…</StateMessage>}><ProjectsView projects={projects.projects} insights={saved.insights} status={projects.status}
          error={projects.error || saved.error} selectedId={selectedProjectId} onSelect={setSelectedProjectId}
          createMode={projectCreateMode} onCreateMode={showProjectCreation} onCreate={createProject}
          onUpdate={updateProject} onDelete={projects.remove} onAssign={saved.assignProject} onNewProject={startProjectForInsight}
          currentTabId={currentPage.tabId} currentVideoId={getYouTubeVideoId(currentPage.url)} /></Suspense> :
        <div className="mx-auto flex w-full min-w-0 max-w-lg flex-col gap-3">
          {restoredSession&&<Suspense fallback={<StateMessage tone="loading">Restoring session…</StateMessage>}><RestoredSessionView session={restoredSession}
            sourceAvailable={restoredSession.sourceKey===recentBase?.sourceKey}
            showConversation={restoredSession.sourceKey!==recentBase?.sourceKey}
            onOpenSource={()=>openRecentSource(restoredSession)} onDismiss={()=>setRestoredSession(undefined)} /></Suspense>}
          <ProjectContextBar projects={projects.projects} useContext={useProjectContext} onContext={enabled=>{setUseProjectContext(enabled);recent.mark('Project')}}
            onProjectSelect={()=>recent.mark('Project')}
            busy={apply.state.status === 'loading'} onVisualize={() => openApplyChooser({ kind: 'current' }, false, true)}
            onChooseApply={() => openApplyChooser({ kind: 'current' }, true)} />
          <CurrentPageCard page={currentPage} contentStatus={(currentPage.pageType === 'x_post' || currentPage.pageType === 'x_thread') &&
            pageContent.status === 'ready' && !xAnalysis.document ? 'unavailable' : pageContent.status} transcriptState={youtubeTranscript}
            content={pageContent.content} articleDocument={articleAnalysis.document} productDocument={productAnalysis.document}
            xDocument={xAnalysis.document} />
          <QuickActions onSummarize={summarize} onSave={() => void saveCurrentPage()} onAsk={focusComposer}
            onApply={() => openApplyChooser({ kind: 'current' })}
            onCompare={currentPage.pageType === 'ecommerce_product' ? () => {
              if (!productAnalysis.document) setNotice('Product details are still loading. Try again shortly.')
              else { setNotice(''); setShoppingTool('compare'); void productComparison.compare() }
            } : undefined}
            onAlternatives={currentPage.pageType === 'ecommerce_product' ? () => {
              if (!productAnalysis.document) setNotice('Product details are still loading. Try again shortly.')
              else { setNotice(''); setShoppingTool('alternatives'); setAlternativesOpen(true) }
            } : undefined}
            onTrack={currentPage.pageType === 'ecommerce_product' ? () => {
              if (!productAnalysis.document) setNotice('Product details are still loading. Try again shortly.')
              else { setNotice(''); setShoppingTool('track') }
            } : undefined} shoppingTool={shoppingTool} />
          <SuggestedSkills context={skillContext} skills={suggestedSkills(skillContext)} selected={selectedSkill}
            busy={skillBusy} instruction={skillInstruction} onInstruction={setSkillInstruction}
            onSelect={skill => { setSelectedSkillId(skill.id); setSkillInstruction('') }}
            onRun={() => { if (selectedSkill) void runSelectedSkill(selectedSkill) }}
            onCancel={() => setSelectedSkillId(undefined)} />
          {applyTarget && <div ref={applyChooserRef} onKeyDown={(event) => {
            if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); setApplyTarget(undefined); focusComposer() }
          }}><Suspense fallback={<StateMessage tone="loading">Opening Projects…</StateMessage>}><ApplyProjectChooser projects={projects.projects}
            onSelect={(project) => applyToProject(applyTarget, project)} onNew={createProjectForApply}
            onCancel={() => { setApplyTarget(undefined); setApplyError('') }} error={applyError || projects.error} /></Suspense></div>}
          {notice && <p role="status" className="rounded-xl border border-indigo-300/10 bg-indigo-300/5 px-3 py-2 text-xs text-slate-400">{notice}</p>}
          {saved.error && <p role="alert" className="text-xs text-amber-200">{saved.error}</p>}
          {selectionVisual && selectedContext && <Suspense fallback={<StateMessage tone="loading">Preparing selection…</StateMessage>}><KnowledgeExplanation key={selectedContext.id} data={selectionVisualization(selectedContext)}
            initialMode="cards" source={selectionSavedSource(selectedContext)} tabId={currentPage.tabId} videoId={selectedContext.videoId}
            onReference={selectedContext.postId ? ref => {
              if (ref.kind === 'post' && currentPage.tabId !== undefined) void scrollToXPost(currentPage.tabId,currentPage.url,ref.postId)
                .then(ok => { if (!ok) setNotice('Could not locate the selected post on this page.') })
            } : undefined}
            canOpenReference={selectedContext.postId ? ref => ref.kind === 'post' : undefined}
            onSave={saveInsight} isSaved={saved.isSaved} onApply={openApplyChooser}>
            <blockquote className="card-surface rounded-xl p-3 text-xs leading-relaxed">{selectedContext.text}</blockquote>
          </KnowledgeExplanation></Suspense>}
          {currentPage.pageType === 'youtube_video' && videoAnalysis.state.status !== 'idle' && <Suspense fallback={<StateMessage tone="loading">Preparing video analysis…</StateMessage>}><VideoAnalysis key={currentPage.url} state={videoAnalysis.state} tabId={currentPage.tabId} videoId={getYouTubeVideoId(currentPage.url)}
            segments={youtubeTranscript.status === 'ready' ? youtubeTranscript.transcript.segments : undefined}
            source={source} onSaveInsight={saveInsight} isSaved={saved.isSaved} onApplyInsight={openApplyChooser} /></Suspense>}
          {currentPage.pageType === 'article' && articleAnalysis.state.status !== 'idle' && <Suspense fallback={<StateMessage tone="loading">Preparing article analysis…</StateMessage>}><ArticleAnalysis key={`article:${currentPage.url}`} state={articleAnalysis.state} document={articleAnalysis.document}
            tabId={currentPage.tabId} source={source} onSaveInsight={saveInsight} isSaved={saved.isSaved}
            onApplyInsight={openApplyChooser} /></Suspense>}
          {(currentPage.pageType === 'x_post' || currentPage.pageType === 'x_thread') && xAnalysis.state.status !== 'idle' && <Suspense fallback={<StateMessage tone="loading">Preparing X analysis…</StateMessage>}><XAnalysis key={`x:${sourceKey}`} state={xAnalysis.state} document={xAnalysis.document}
            tabId={currentPage.tabId} pageUrl={currentPage.url} source={source} onSaveInsight={saveInsight} isSaved={saved.isSaved}
            onApplyInsight={openApplyChooser} /></Suspense>}
          {shoppingTool === 'understand' && currentPage.pageType === 'ecommerce_product' && productAnalysis.state.status !== 'idle' && <Suspense fallback={<StateMessage tone="loading">Preparing product analysis…</StateMessage>}><ProductAnalysis key={`product:${sourceKey}`} state={productAnalysis.state} document={productAnalysis.document}
            source={source} onSaveInsight={saveInsight} isSaved={saved.isSaved} onApplyInsight={openApplyChooser} /></Suspense>}
          {shoppingTool === 'compare' && <Suspense fallback={<StateMessage tone="loading">Opening comparison…</StateMessage>}><ProductComparison state={productComparison.state} source={source} onSaveInsight={saveInsight}
            isSaved={saved.isSaved} onApplyInsight={openApplyChooser} /></Suspense>}
          {alternativesOpen && shoppingTool === 'alternatives' && <Suspense fallback={<StateMessage tone="loading">Opening alternatives…</StateMessage>}><ProductAlternatives key={`alternatives:${sourceKey}`} open onClose={() => { setAlternativesOpen(false); setShoppingTool('understand') }}
            document={productAnalysis.document} state={productRecommendations.state}
            onFind={(request) => void productRecommendations.recommend(request)} onInvalidate={productRecommendations.clear}
            onSelectionChange={setSelectedRecommendationUrls} source={source}
            onSave={saveInsight} isSaved={saved.isSaved} onApply={openApplyChooser}
            onTrack={(document) => tracking.start({ document, mode: 'same_retailer', rule: { type: 'history_only' } })}
            tracked={tracking.items} /></Suspense>}
          {shoppingTool === 'track' && <Suspense fallback={<StateMessage tone="loading">Opening tracking…</StateMessage>}><ProductTracking key={`tracking:${sourceKey}`} document={productAnalysis.document} comparison={productComparison.state}
            records={currentTracked} busyId={tracking.busyId} onStart={tracking.start}
            onCheck={(id) => void tracking.check(id)} onToggle={(id, enabled) => void tracking.toggle(id, enabled)}
            onDelete={(id) => void tracking.remove(id)} source={source} onSaveInsight={saveInsight}
            isSaved={saved.isSaved} onApplyInsight={openApplyChooser} /></Suspense>}
          {tracking.error && productAnalysis.document && <p role="alert" className="text-[11px] text-amber-200">{tracking.error}</p>}
          {apply.state.status === 'loading' && <p role="status" className="card-surface rounded-xl px-3.5 py-3 text-[12px] text-indigo-200">Applying source to {apply.state.projectName}...</p>}
          {apply.state.status === 'error' && <p role="alert" className="card-surface rounded-xl px-3.5 py-3 text-[12px] text-amber-200">{apply.state.message}</p>}
          {apply.state.status === 'ready' && <Suspense fallback={<StateMessage tone="loading">Preparing Project result…</StateMessage>}><AppliedContextView key={`${apply.state.projectName}:${projectVisual}`} visual={projectVisual} projectName={apply.state.projectName} result={apply.state.result}
            source={source} onSave={saveInsight} isSaved={saved.isSaved} onApply={openApplyChooser}
            segments={youtubeTranscript.status === 'ready' ? youtubeTranscript.transcript.segments : undefined}
            tabId={currentPage.tabId} videoId={getYouTubeVideoId(currentPage.url)} /></Suspense>}
          <Suggestions onSelect={(prompt) => { setDraft(prompt); focusComposer() }} />
          {(chat.messages.length>0 || chat.status!=='idle' || chat.error) && <Suspense fallback={<StateMessage tone="loading">Opening conversation…</StateMessage>}><Chat messages={chat.messages} status={chat.status} error={chat.error} localServerOffline={localServerStatus==='offline'} tabId={currentPage.tabId} videoId={getYouTubeVideoId(currentPage.url)}
            pageUrl={currentPage.url}
            source={selectedContext ? selectionSavedSource(selectedContext) : contextState.includeCurrentSource ? source : undefined}
            onSaveAnswer={saveInsight} isSaved={saved.isSaved} onApplyAnswer={openApplyChooser} /></Suspense>}
        </div>}
      </main>
      {view === 'current' && <footer className="panel-footer shrink-0 px-3.5 pb-3 pt-2.5">
        <div className="mx-auto max-w-lg">
          <ContextTray context={resolvedContext} openRequest={contextTrayRequest} source={currentPage.status === 'connected' ? {
            title: currentPage.title, type: currentPage.pageType.replaceAll('_',' '), ready: sourceReadyForReason } : undefined}
            project={activeProject.project ? { id: activeProject.project.id, name: activeProject.project.name } : undefined}
            savedInsights={saved.insights} recentSessions={recent.sessions}
            onCurrentSource={enabled => contextStore.setPreference({ includeCurrentSource: enabled })}
            onProject={setUseProjectContext}
            onMemory={enabled => setContextState(current => ({ ...current, includeMemory: enabled }))}
            onRemoveSelection={id => { setContextState(current => ({ ...current, selections: current.selections.filter(item => item.id !== id),
              pinnedSelectionIds:current.pinnedSelectionIds.filter(item=>item!==id),
              disabledSourceIds:current.disabledSourceIds.filter(item=>item!==`selection:${id}`) })); setSelectionVisual(false) }}
            onRemoveNearby={id => setContextState(current => ({ ...current, selections: current.selections.map(item =>
              item.id === id ? { ...item, surroundingText: undefined } : item) }))}
            onRemoveSaved={id => setContextState(current => ({ ...current, manualSources: current.manualSources.filter(item => item.id !== id),
              disabledSourceIds:current.disabledSourceIds.filter(item=>item!==`saved:${id}`) }))}
            onRemoveMemory={id => setContextState(current => ({ ...current, memoryItems: current.memoryItems.filter(item => item.id !== id),
              disabledSourceIds:current.disabledSourceIds.filter(item=>item!==`memory:${id}`) }))}
            onRemoveRecent={id=>setContextState(current=>({...current,recentItems:current.recentItems.filter(item=>item.id!==id),
              disabledSourceIds:current.disabledSourceIds.filter(item=>item!==`recent:${id}`)}))}
            onToggleItem={id=>setContextState(current=>id.startsWith('memory:')&&!current.includeMemory?
              {...current,includeMemory:true,disabledSourceIds:current.disabledSourceIds.filter(item=>item!==id)}:
              toggleContextItem(current,id))}
            onPinSelection={id=>setContextState(current=>toggleSelectionPin(current,id))}
            onAddSaved={id => {setContextState(current => addSavedContext(current,id));recent.mark('Context')}}
            onAddRecent={session=>{setContextState(current=>addRecentContext(current,session));recent.mark('Context')}}
            onOpenMemory={()=>{setView('memory');requestAnimationFrame(()=>findInApp<HTMLInputElement>('[aria-label="Search your knowledge"]')?.focus())}}
            onReason={runReasoning}
            onClearTemporary={() => { setContextState(clearTemporaryContext); setSelectionVisual(false) }} />
          <Composer value={draft} onChange={setDraft} onSend={sendMessage} inputRef={inputRef} busy={chat.status !== 'idle'} />
        </div>
      </footer>}
      {paletteOpen && <Suspense fallback={<StateMessage tone="loading">Opening commands…</StateMessage>}><CommandPalette open state={commandState} actions={paletteActions} projects={projects.projects}
        activeProjectId={activeProject.projectId} onSwitchProject={id => { void activeProject.select(id);recent.mark('Project') }}
        onTheme={saveTheme} onGlass={saveGlass} onAsk={question => { setView('current'); void askCurrent(question) }}
        onClose={() => setPaletteOpen(false)} /></Suspense>}
      </div>
    </div></ActiveProjectContext.Provider>
  )
}
