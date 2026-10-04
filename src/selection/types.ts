import { isSupportedWorkspaceUrl, validTicket } from '../workspace/protocol'

export const SELECTION_LIMIT = 8_000
export const SURROUNDING_LIMIT = 2_000
export const selectionActions = ['ask', 'explain', 'simplify', 'visualize', 'save', 'apply', 'add_to_context'] as const
export type SelectionAction = typeof selectionActions[number]
export interface SelectionContext {
  id: string; text: string; sourceId: string
  sourceType: 'youtube' | 'article' | 'x' | 'product' | 'webpage'
  sourceTitle: string; url: string; capturedAt: number
  pageUrl?: string
  surroundingText?: string; heading?: string; anchorId?: string
  videoId?: string; timestampSeconds?: number; postId?: string; productId?: string
}
// Collection shape is future-compatible; this step deliberately activates one snippet.
export interface SelectionCollection { snippets: SelectionContext[] }
export interface SelectionCommand { action: SelectionAction; context: SelectionContext }
export const normalizeSelection = (text: string) => text.replace(/\s+/g, ' ').trim()
export function meaningfulSelection(text: string): boolean {
  const clean = normalizeSelection(text)
  return clean.length <= SELECTION_LIMIT && clean.replace(/\s/g, '').length >= 8
}
export function validateSelection(value: unknown): SelectionContext | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return
  const v = value as Record<string, unknown>
  const keys = ['id','text','sourceId','sourceType','sourceTitle','url','pageUrl','capturedAt','surroundingText','heading','anchorId','videoId','timestampSeconds','postId','productId']
  if (Object.keys(v).some(k => !keys.includes(k)) || !validTicket(v.id) || typeof v.text !== 'string' || !meaningfulSelection(v.text) ||
    !['youtube','article','x','product','webpage'].includes(String(v.sourceType)) ||
    !isSupportedWorkspaceUrl(typeof v.url === 'string' ? v.url : '') || String(v.url).length > 2_000 ||
    typeof v.capturedAt !== 'number' || !Number.isFinite(v.capturedAt) || v.capturedAt <= 0) return
  for (const [key, max] of [['sourceId',2500],['sourceTitle',300],['surroundingText',SURROUNDING_LIMIT],['heading',250],['anchorId',250],['productId',2500]] as const) {
    if (v[key] === undefined && !['sourceId','sourceTitle'].includes(key)) continue
    if (typeof v[key] !== 'string' || !String(v[key]).trim() || String(v[key]).length > max) return
  }
  if (v.videoId !== undefined && (typeof v.videoId !== 'string' || !/^[\w-]{11}$/.test(v.videoId))) return
  if (v.pageUrl !== undefined && (typeof v.pageUrl !== 'string' || v.pageUrl.length > 2000 || !isSupportedWorkspaceUrl(v.pageUrl))) return
  if (v.postId !== undefined && (typeof v.postId !== 'string' || !/^\d{5,25}$/.test(v.postId))) return
  if (v.timestampSeconds !== undefined && (typeof v.timestampSeconds !== 'number' || !Number.isFinite(v.timestampSeconds) || v.timestampSeconds < 0 || !v.videoId)) return
  if (v.sourceType === 'youtube' && !v.videoId || v.sourceType === 'x' && !v.postId || v.sourceType === 'product' && !v.productId) return
  return { ...v, text: normalizeSelection(v.text) } as unknown as SelectionContext
}
export function validateSelectionCommand(value: unknown): SelectionCommand | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return
  const v = value as Record<string, unknown>, context = validateSelection(v.context)
  return Object.keys(v).length === 2 && selectionActions.includes(v.action as SelectionAction) && context
    ? { action: v.action as SelectionAction, context } : undefined
}
export function sameSelectionPage(a: string, b: string): boolean {
  try { const x = new URL(a), y = new URL(b); x.hash = ''; y.hash = ''; return x.href === y.href } catch { return false }
}
