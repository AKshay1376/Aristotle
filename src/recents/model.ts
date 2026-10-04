import type { ChatMessage } from '../ask/types'
import type { ExplanationMode } from '../knowledge/types'
import type { CurrentPage } from '../lib/currentPage'
import type { PageContentState } from '../types/pageContent'
import type { DetectedApp } from '../skills/detect'
import { getYouTubeVideoId } from '../youtube/getVideoId'
import type { ReasoningMode } from '../multiSource/types'

export type RecentApp = DetectedApp['app'] | 'x' | 'article'
export type RecentActivity = 'Ask' | 'Understand' | 'Skill' | 'Save' | 'Apply' | 'Context' | 'Project' | 'Visualize' | 'Synthesize'
export interface StoredConversationSummary { messages: ChatMessage[]; questionCount: number }
export interface StoredContextSummary { includeCurrentSource: boolean; includeProjectContext: boolean; includeMemory: boolean;
  savedInsightIds: string[]; memoryItems: { id: string; title: string; excerpt: string; sourceType: string }[];
  recentSessionIds?:string[];selectionCount: number }
export interface StoredAnalysisSnapshot { kind: string; title: string; summary: string;
  groups: Record<string, { heading: string; body?: string; timestamp?: number }[]> }
export interface StoredSkillResultSummary { skillId?: string; title: string; summary: string }
export interface StoredReasoningSummary {mode:ReasoningMode;summary:string;sourceTitles:string[]}
export interface RecentSession {
  id: string; sourceKey: string; app: RecentApp; pageType: string; title: string; url?: string; domain?: string
  sourceIdentity?: { videoId?: string; githubRepo?: string; githubPrNumber?: number; gmailThreadId?: string;
    productId?: string; postId?: string }
  activeProjectId?: string; projectName?: string; askThread?: StoredConversationSummary
  contextSummary?: StoredContextSummary; analysisSnapshot?: StoredAnalysisSnapshot
  skillResultSummary?: StoredSkillResultSummary; visualMode?: ExplanationMode
  reasoningSummary?:StoredReasoningSummary
  activities: RecentActivity[]; createdAt: number; updatedAt: number; lastOpenedAt: number
  pinned?: boolean; sensitive?: boolean
}

export interface RecentCapture extends Omit<RecentSession,'id'|'activities'|'createdAt'|'updatedAt'|'lastOpenedAt'|'pinned'> {}

const redact = (value: string) => value
  .replace(/\b(?:authorization|bearer|api[_ -]?key|password|passwd|secret|token)\s*[:=]\s*\S+/gi, '[redacted]')
  .replace(/\b(?:sk-[A-Za-z0-9_-]{12,}|xai-[A-Za-z0-9_-]{12,}|gsk_[A-Za-z0-9_-]{12,}|AQ\.[A-Za-z0-9_-]{12,})\b/g, '[redacted]')
  .replace(/\b(?:otp|one.time (?:code|password)|verification code|passcode)\s*(?::|#|-|is)?\s*\d{4,8}\b/gi, '[redacted code]')
  .replace(/\b(?:\d[ -]?){13,19}\b/g, '[redacted number]')
const clean = (value: string | undefined, max: number) => redact(value || '').replace(/\s+/g,' ').trim().slice(0,max)
const cleanGmail = (value:string|undefined,max:number)=>clean(value,max)
  .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi,'[email]')
  .replace(/(?:[$€£₹]\s*\d[\d,.]*|\b(?:USD|EUR|INR|GBP)\s*\d[\d,.]*)/gi,'[amount]')
  .replace(/\b\d{4,8}\b/g,'[number]')

export function safeRecentUrl(raw: string): string | undefined {
  try {
    const url = new URL(raw)
    if (!['http:','https:'].includes(url.protocol) || url.username || url.password) return
    const host = url.hostname.toLowerCase()
    const path = url.pathname
    url.search = ''
    url.hash = ''
    if (host === 'youtube.com' || host.endsWith('.youtube.com')) {
      const id = new URL(raw).searchParams.get('v')
      if (path === '/watch' && id && /^[\w-]{11}$/.test(id)) url.searchParams.set('v',id)
    }
    if (host === 'mail.google.com') {
      const hash = new URL(raw).hash
      if (/^#(?:inbox|all|sent|drafts|starred|important|trash|spam)\/[A-Za-z0-9_-]{10,}$/.test(hash)) url.hash = hash
      else if (/^#search\/[^/]+\/[A-Za-z0-9_-]{10,}$/.test(hash)) url.hash = `#all/${hash.split('/').at(-1)}`
    }
    return url.href.slice(0,2048)
  } catch { return }
}

const keyHash = (value: string): string => {
  let hash = 2166136261
  for (let i=0;i<value.length;i++) hash = Math.imul(hash ^ value.charCodeAt(i),16777619)
  return (hash >>> 0).toString(36)
}

export function recentSource(page: CurrentPage, detected: DetectedApp, content?: PageContentState):
  Pick<RecentCapture,'sourceKey'|'app'|'pageType'|'title'|'url'|'domain'|'sourceIdentity'|'sensitive'> | undefined {
  if (page.status !== 'connected') return
  const url = safeRecentUrl(page.url)
  if (!url) return
  const parsed = new URL(url)
  const app: RecentApp = detected.app === 'generic' && page.pageType === 'article' ? 'article' :
    detected.app === 'generic' && page.pageType.startsWith('x_') ? 'x' : detected.app
  const sourceIdentity: NonNullable<RecentCapture['sourceIdentity']> = {}
  if (app === 'youtube') sourceIdentity.videoId = getYouTubeVideoId(page.url)
  if (app === 'github') {
    const parts = parsed.pathname.split('/').filter(Boolean)
    sourceIdentity.githubRepo = parts.length >= 2 ? `${parts[0]}/${parts[1]}` : undefined
    if (parts[2] === 'pull' && /^\d+$/.test(parts[3] || '')) sourceIdentity.githubPrNumber = Number(parts[3])
  }
  if (app === 'gmail' && detected.pageType === 'gmail.thread')
    sourceIdentity.gmailThreadId = parsed.hash.split('/').at(-1) || undefined
  if (app === 'product' && content?.content?.shopping?.product?.sourceId)
    sourceIdentity.productId = `product-${keyHash(content.content.shopping.product.sourceId)}`
  if (app === 'x') sourceIdentity.postId = parsed.pathname.match(/\/status\/(\d+)/)?.[1]
  const identity = app === 'youtube' && sourceIdentity.videoId ? `youtube:${sourceIdentity.videoId}` :
    app === 'gmail' && sourceIdentity.gmailThreadId ? `gmail:${sourceIdentity.gmailThreadId}` :
      app === 'github' ? `github:${parsed.pathname.replace(/\/$/,'')}` :
        app === 'product' && sourceIdentity.productId ? sourceIdentity.productId : `${app}:${detected.pageType}:${url}`
  return { sourceKey: `${app}:${keyHash(identity)}`, app, pageType: detected.pageType,
    title: app === 'gmail' ? detected.pageType === 'gmail.thread' ? 'Gmail thread' : 'Gmail inbox' :
      clean(content?.content?.title || page.title || detected.label,200) || detected.label,
    url, domain: parsed.hostname, sourceIdentity, sensitive: app === 'gmail' || app === 'github' }
}

export function sanitizeRecentCapture(value: RecentCapture): RecentCapture {
  const gmail = value.app === 'gmail'
  const messages = value.askThread?.messages.slice(-12).map(message => ({
    id: clean(message.id,100), role: message.role,
    content: gmail ? cleanGmail(message.content,600) : clean(message.content,value.app==='github'?600:1_200),
    ...(message.emailClassifications ? { emailClassifications: message.emailClassifications.slice(0,10).map(item => ({
      sender:cleanGmail(item.sender,100),subject:cleanGmail(item.subject,150),intent:cleanGmail(item.intent,200),
      category:clean(item.category,60),requiresReply:item.requiresReply,actionRequired:item.actionRequired })) } : {}),
  })).filter(message=>message.id && message.content) as ChatMessage[] | undefined
  const context = value.contextSummary
  const snapshot = value.analysisSnapshot
  const groups: StoredAnalysisSnapshot['groups'] = {}
  if (snapshot) for (const [name,items] of Object.entries(snapshot.groups).slice(0,8)) {
    groups[clean(name,60)] = items.slice(0,8).map(item => ({heading:clean(item.heading,150),
      ...(item.body ? {body:clean(item.body,500)} : {}),
      ...(typeof item.timestamp === 'number' && Number.isFinite(item.timestamp) && item.timestamp >= 0 ? {timestamp:item.timestamp} : {})
    })).filter(item=>item.heading)
  }
  return { sourceKey:clean(value.sourceKey,160),app:value.app,pageType:clean(value.pageType,80),
    title:gmail?cleanGmail(value.title,200):clean(value.title,200), url:value.url ? safeRecentUrl(value.url) : undefined,
    domain:clean(value.domain,120), projectName:clean(value.projectName,120),
    sourceIdentity:value.sourceIdentity ? {
      videoId:clean(value.sourceIdentity.videoId,32),githubRepo:clean(value.sourceIdentity.githubRepo,200),
      githubPrNumber:Number.isSafeInteger(value.sourceIdentity.githubPrNumber)?value.sourceIdentity.githubPrNumber:undefined,
      gmailThreadId:clean(value.sourceIdentity.gmailThreadId,100),
      productId:clean(value.sourceIdentity.productId,100),postId:clean(value.sourceIdentity.postId,40)} : undefined,
    activeProjectId:clean(value.activeProjectId,100),visualMode:value.visualMode,
    sensitive:Boolean(value.sensitive),
    askThread:messages ? {messages,questionCount:messages.filter(message=>message.role==='user').length} : undefined,
    contextSummary: context ? { includeCurrentSource:context.includeCurrentSource,
      includeProjectContext:context.includeProjectContext,includeMemory:context.includeMemory,
      savedInsightIds:context.savedInsightIds.slice(0,4).map(id=>clean(id,100)),
      recentSessionIds:context.recentSessionIds?.slice(0,4).map(id=>clean(id,100))||[],
      memoryItems:context.memoryItems.slice(0,4).map(item=>({id:clean(item.id,100),title:gmail?cleanGmail(item.title,150):clean(item.title,150),
        excerpt:gmail?cleanGmail(item.excerpt,300):clean(item.excerpt,300),sourceType:clean(item.sourceType,40)})),selectionCount:Math.min(4,Math.max(0,context.selectionCount))} : undefined,
    analysisSnapshot:snapshot ? {kind:clean(snapshot.kind,40),title:clean(snapshot.title,200),
      summary:gmail?cleanGmail(snapshot.summary,1_500):clean(snapshot.summary,1_500),groups} : undefined,
    skillResultSummary:value.skillResultSummary ? {skillId:clean(value.skillResultSummary.skillId,100),
      title:clean(value.skillResultSummary.title,150),summary:gmail?cleanGmail(value.skillResultSummary.summary,1_000):clean(value.skillResultSummary.summary,1_000)} : undefined,
    reasoningSummary:value.reasoningSummary?{mode:value.reasoningSummary.mode,
      summary:gmail?cleanGmail(value.reasoningSummary.summary,1000):clean(value.reasoningSummary.summary,1000),
      sourceTitles:value.reasoningSummary.sourceTitles.slice(0,8).map(title=>gmail?cleanGmail(title,120):clean(title,120))}:undefined }
}
