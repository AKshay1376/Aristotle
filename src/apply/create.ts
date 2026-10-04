import type { VideoAnalysisState } from '../ai/types'
import { getAskContext, getSourceIdentity } from '../ask/context'
import type { CurrentPage } from '../lib/currentPage'
import type { AristotleProject } from '../projects/types'
import { sourceFromCurrentPage } from '../saved/create'
import type { SavedInsight, SavedSource } from '../saved/types'
import type { PageContentState } from '../types/pageContent'
import type { YouTubeTranscriptState } from '../types/youtube'
import { selectRelevantSavedInsights } from './retrieval'
import { getXPostId } from '../x/identity'
import type { ApplyRequest } from './types'
import type { ComparisonState } from '../shopping/comparison/types'
import type { SelectionContext } from '../selection/types'
import { sameSelectionPage } from '../selection/types'
import { selectionSavedSource } from '../selection/context'
import type { MultiSourceAnswer } from '../multiSource/types'

export type ApplyTarget =
  | { kind: 'selection'; context: SelectionContext }
  | { kind: 'current' }
  | { kind: 'insight' | 'chat'; title: string; content: string; timestamp?: number; timestamps?: number[]; source: SavedSource }
  | {kind:'synthesis';answer:MultiSourceAnswer}

const sameSource = (current: SavedSource, target: SavedSource): boolean => {
  if (current.type === 'youtube' || target.type === 'youtube') return current.videoId !== undefined && current.videoId === target.videoId
  if (current.type === 'x' || target.type === 'x') return current.type === 'x' && target.type === 'x' &&
    getXPostId(current.url) !== undefined && getXPostId(current.url) === getXPostId(target.url)
  if (current.type === 'product' || target.type === 'product') return current.type === 'product' && target.type === 'product' &&
    current.productId !== undefined && current.productId === target.productId
  try {
    const a = new URL(current.url); a.hash = ''
    const b = new URL(target.url); b.hash = ''
    return a.href === b.href
  } catch { return false }
}

export function createApplyRequest(target: ApplyTarget, project: AristotleProject, page: CurrentPage,
  content: PageContentState, transcript: YouTubeTranscriptState, analysis: VideoAnalysisState,
  saved: SavedInsight[], comparison?: ComparisonState): ApplyRequest {
  const current = target.kind === 'selection' ? selectionSavedSource(target.context) : sourceFromCurrentPage(page, content)
  if (!current && target.kind !== 'synthesis') throw new Error('Open a supported webpage or video to use Apply.')
  const projectInfo: ApplyRequest['project'] = {
    name: project.name, ...(project.description ? { description: project.description } : {}),
    ...(project.type ? { type: project.type } : {}), ...(project.goals?.length ? { goals: project.goals } : {}),
    ...(project.context ? { context: project.context } : {}),
  }
  let source: ApplyRequest['source']
  let sourceContent: string
  let segments: ApplyRequest['segments']
  let articleSections: ApplyRequest['articleSections']
  let xDocument: ApplyRequest['xDocument']
  let productDocument: ApplyRequest['productDocument']
  if(target.kind==='synthesis'){
    const link=target.answer.sources.find(item=>target.answer.coverage.usedSourceIds.includes(item.id)&&item.url)?.url
    if(!link)throw new Error('A linked source is needed to Apply this synthesis.')
    source={sourceId:`synthesis:${target.answer.coverage.usedSourceIds.join(':').slice(0,180)}`,
      type:'insight',title:'Multi-source synthesis',url:link}
    sourceContent=[target.answer.summary,...target.answer.findings.map(item=>
      `${item.status}: ${item.claim} — ${item.explanation} [${item.sourceIds.map(id=>target.answer.sources.find(source=>source.id===id)?.title||id).join(', ')}]`),
      ...target.answer.actions.map(item=>`Action: ${item}`)].join('\n').slice(0,10_000)
  } else if (target.kind === 'selection') {
    if (!sameSelectionPage(page.url,target.context.pageUrl ?? target.context.url)) throw new Error('The current source changed. Select the passage again.')
    source = { sourceId: `selection:${target.context.id}`, type: 'insight', title: target.context.heading || 'Selected passage',
      url: target.context.url, ...(target.context.videoId ? { videoId: target.context.videoId } : {}),
      ...(target.context.timestampSeconds !== undefined ? { timestamp: target.context.timestampSeconds } : {}) }
    sourceContent = target.context.text + (target.context.heading ? `\nSource section: ${target.context.heading}` : '')
  } else if (target.kind === 'current') {
    if(!current)throw new Error('Current source is unavailable for Apply.')
    const context = getAskContext(page, content, transcript, analysis)
    if (context.status !== 'ready') throw new Error(context.message)
    const sourceId = getSourceIdentity(page, content)
    if (context.source.kind === 'youtube') {
      source = { sourceId, type: 'youtube', title: context.source.title, url: page.url, videoId: context.source.videoId }
      sourceContent = ''
      segments = context.source.segments
    } else if (context.source.kind === 'x') {
      source = { sourceId, type: 'x', title: current.title, url: current.url }
      sourceContent = context.source.document.combinedText
      xDocument = context.source.document
    } else if (context.source.kind === 'product') {
      productDocument = context.source.document
      source = { sourceId: productDocument.sourceId, type: 'product', title: productDocument.title,
        url: productDocument.normalizedUrl }
      sourceContent = [productDocument.title, productDocument.description, productDocument.price?.display,
        ...productDocument.specifications.map((item) => `${item.name}: ${item.value}`)].filter(Boolean).join(' · ').slice(0, 5_000)
    } else if (context.source.kind === 'webpage') {
      source = { sourceId: `page:${page.hostname}`, type: current.type === 'article' ? 'article' : 'webpage',
        title: context.source.title, url: page.url }
      sourceContent = context.source.articleText?.trim() || context.source.mainText
      if (current.type === 'article') articleSections = context.source.sections
    } else throw new Error('Current source content is unavailable.')
  } else {
    if (!current || !sameSource(current, target.source)) throw new Error('The current source changed. Choose Apply again.')
    source = { sourceId: `${target.kind}:${target.source.videoId ?? page.hostname}`, type: target.kind,
      title: target.title, url: target.source.url,
      ...(target.source.videoId ? { videoId: target.source.videoId } : {}),
      ...(target.timestamp !== undefined ? { timestamp: target.timestamp } : {}),
      ...(target.timestamps?.length ? { timestamps: target.timestamps.slice(0, 4) } : {}) }
    sourceContent = target.content
  }
  const relevantSavedInsights = target.kind==='synthesis'?[]:selectRelevantSavedInsights(project,
    `${source.title} ${sourceContent || segments?.slice(0, 100).map((item) => item.text).join(' ') || ''}`, saved)
  return { projectId: project.id, source, sourceContent, ...(segments ? { segments } : {}),
    ...(articleSections?.length ? { articleSections } : {}),
    ...(xDocument ? { xDocument } : {}),
    ...(productDocument ? { productDocument } : {}),
    ...(productDocument && comparison?.status === 'ready' && comparison.comparison.currentProduct.sourceId === productDocument.sourceId
      ? { productComparison: comparison.comparison } : {}),
    project: projectInfo, relevantSavedInsights }
}
