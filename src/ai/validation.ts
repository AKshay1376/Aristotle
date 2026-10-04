import type { AnalyzeVideoRequest, VideoAnalysis } from './types'
import { MAX_TRANSCRIPT_CHARACTERS, MAX_TRANSCRIPT_SEGMENTS, MAX_TRANSCRIPT_SEGMENT_CHARACTERS } from '../youtube/transcriptLimits'

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value && typeof value === 'object' && !Array.isArray(value))

const clean = (value: unknown, max: number): string | undefined =>
  typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : undefined

const validTimestamp = (value: unknown, maxTimestamp?: number): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 &&
  (maxTimestamp === undefined || value <= maxTimestamp + 60)

function readItems<T>(
  input: unknown,
  limit: number,
  reader: (item: Record<string, unknown>) => T | undefined,
): T[] | undefined {
  if (!Array.isArray(input) || input.length > limit) return undefined
  const output: T[] = []
  for (const value of input) {
    if (!isRecord(value)) return undefined
    const item = reader(value)
    if (!item) return undefined
    output.push(item)
  }
  return output
}

function optionalTimestamp(value: unknown, max?: number): number | undefined | false {
  if (value === undefined || value === null) return undefined
  return validTimestamp(value, max) ? value : false
}

export function validateVideoAnalysis(input: unknown, maxTimestamp?: number): VideoAnalysis | undefined {
  if (!isRecord(input)) return undefined
  const tldr = clean(input.tldr, 2_000)
  if (!tldr) return undefined

  const keyIdeas = readItems(input.keyIdeas, 12, (item) => {
    const title = clean(item.title, 180)
    const explanation = clean(item.explanation, 1_000)
    const timestamp = optionalTimestamp(item.timestamp, maxTimestamp)
    return title && explanation && timestamp !== false ? { title, explanation, timestamp } : undefined
  })
  const frameworks = readItems(input.frameworks, 8, (item) => {
    const name = clean(item.name, 180)
    const explanation = clean(item.explanation, 1_000)
    const timestamp = optionalTimestamp(item.timestamp, maxTimestamp)
    return name && explanation && timestamp !== false ? { name, explanation, timestamp } : undefined
  })
  const claims = readItems(input.claims, 12, (item) => {
    const claim = clean(item.claim, 800)
    const context = item.context === null || item.context === undefined ? undefined : clean(item.context, 800)
    const timestamp = optionalTimestamp(item.timestamp, maxTimestamp)
    return claim && timestamp !== false && (item.context === null || item.context === undefined || context !== undefined)
      ? { claim, context, timestamp } : undefined
  })
  const actionItems = readItems(input.actionItems, 12, (item) => {
    const action = clean(item.action, 800)
    const reason = item.reason === null || item.reason === undefined ? undefined : clean(item.reason, 800)
    const timestamp = optionalTimestamp(item.timestamp, maxTimestamp)
    return action && timestamp !== false && (item.reason === null || item.reason === undefined || reason !== undefined)
      ? { action, reason, timestamp } : undefined
  })
  const highlights = readItems(input.highlights, 10, (item) => {
    const title = clean(item.title, 180)
    const explanation = clean(item.explanation, 1_000)
    return title && explanation && validTimestamp(item.timestamp, maxTimestamp)
      ? { title, explanation, timestamp: item.timestamp } : undefined
  })
  if (!keyIdeas || !frameworks || !claims || !actionItems || !highlights) return undefined
  return { tldr, keyIdeas, frameworks, claims, actionItems, highlights }
}

export function validateAnalyzeVideoRequest(input: unknown): AnalyzeVideoRequest | undefined {
  if (!isRecord(input) || typeof input.videoId !== 'string' || !/^[\w-]{11}$/.test(input.videoId)) return undefined
  const title = clean(input.title, 300)
  const channel = input.channel === undefined ? undefined : clean(input.channel, 200)
  const description = input.description === undefined ? undefined : clean(input.description, 3_000)
  if (!title || (input.channel !== undefined && channel === undefined) ||
    (input.description !== undefined && description === undefined) ||
    !Array.isArray(input.segments) || !input.segments.length || input.segments.length > MAX_TRANSCRIPT_SEGMENTS) return undefined

  let total = 0
  const segments = []
  for (const item of input.segments) {
    if (!isRecord(item) || !validTimestamp(item.start)) return undefined
    const text = clean(item.text, MAX_TRANSCRIPT_SEGMENT_CHARACTERS)
    if (!text || typeof item.text !== 'string' || item.text.length > MAX_TRANSCRIPT_SEGMENT_CHARACTERS) return undefined
    total += text.length
    if (total > MAX_TRANSCRIPT_CHARACTERS) return undefined
    const duration = item.duration === undefined ? undefined : item.duration
    if (duration !== undefined && (!validTimestamp(duration) || duration > 86_400)) return undefined
    segments.push({ text, start: item.start, duration })
  }
  segments.sort((a, b) => a.start - b.start)
  const requestId = input.requestId
  if (requestId !== undefined && (typeof requestId !== 'string' || !/^[0-9a-f-]{36}$/i.test(requestId))) return undefined
  const durationSeconds = input.durationSeconds
  if (durationSeconds !== undefined && (typeof durationSeconds !== 'number' || !Number.isFinite(durationSeconds) ||
    durationSeconds <= 0 || durationSeconds > 172_800)) return undefined
  return { videoId: input.videoId, title, channel, description, segments,
    ...(typeof requestId === 'string' ? { requestId } : {}),
    ...(typeof durationSeconds === 'number' ? { durationSeconds } : {}) }
}
