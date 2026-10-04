import { validateSelection } from '../selection/types'
import type { AskContextEvidence, AskContextPackage } from './model'

const record = (value: unknown): value is Record<string, unknown> =>
  Boolean(value && typeof value === 'object' && !Array.isArray(value))
const text = (value: unknown, max: number): value is string =>
  typeof value === 'string' && Boolean(value.trim()) && value.length <= max
const webUrl = (value: unknown): value is string => {
  if (!text(value, 2_000)) return false
  try { return ['http:', 'https:'].includes(new URL(value).protocol) } catch { return false }
}
const evidenceKeys = new Set(['id','title','excerpt','sourceTitle','sourceUrl','sourceType',
  'heading','postId','productId','timestampSeconds'])

function validateEvidence(value: unknown): AskContextEvidence | undefined {
  if (!record(value) || Object.keys(value).some(key => !evidenceKeys.has(key)) ||
    !text(value.id, 200) || !text(value.title, 300) || !text(value.excerpt, 1_200)) return
  for (const [key, max] of [['sourceTitle',300],['sourceType',40],['heading',250],
    ['postId',25],['productId',250]] as const) {
    if (value[key] !== undefined && !text(value[key], max)) return
  }
  if (value.sourceUrl !== undefined && !webUrl(value.sourceUrl)) return
  if (value.timestampSeconds !== undefined && (typeof value.timestampSeconds !== 'number' ||
    !Number.isFinite(value.timestampSeconds) || value.timestampSeconds < 0)) return
  return { id: value.id, title: value.title, excerpt: value.excerpt,
    ...(value.sourceTitle ? { sourceTitle: value.sourceTitle as string } : {}),
    ...(value.sourceUrl ? { sourceUrl: value.sourceUrl as string } : {}),
    ...(value.sourceType ? { sourceType: value.sourceType as string } : {}),
    ...(value.heading ? { heading: value.heading as string } : {}),
    ...(value.postId ? { postId: value.postId as string } : {}),
    ...(value.productId ? { productId: value.productId as string } : {}),
    ...(value.timestampSeconds !== undefined ? { timestampSeconds: value.timestampSeconds } : {}) }
}

export function validateAskContextPackage(value: unknown): AskContextPackage | undefined {
  if (!record(value) || Object.keys(value).some(key=>!['manualSources','memoryItems','selections','recentSessions'].includes(key)) ||
    !Array.isArray(value.selections) || !Array.isArray(value.manualSources) || !Array.isArray(value.memoryItems) ||
    value.selections.length > 4 || value.manualSources.length > 4 || value.memoryItems.length > 4 ||
    (value.recentSessions !== undefined && (!Array.isArray(value.recentSessions)||value.recentSessions.length>4))) return
  const selections = value.selections.map(validateSelection)
  const manualSources = value.manualSources.map(validateEvidence)
  const memoryItems = value.memoryItems.map(validateEvidence)
  const recentSessions = value.recentSessions?.map(validateEvidence)
  if ([...selections,...manualSources,...memoryItems,...(recentSessions||[])].some(item => !item)) return
  const result = { selections: selections as AskContextPackage['selections'],
    manualSources: manualSources as AskContextPackage['manualSources'],
    memoryItems: memoryItems as AskContextPackage['memoryItems'],
    ...(recentSessions?{recentSessions:recentSessions as AskContextEvidence[]}:{}) }
  if (JSON.stringify(result).length > 30_000) return
  return result
}
