import type { TranscriptChunk } from '../src/ai/chunking'

export interface VideoSectionAnalysis {
  startSeconds: number
  endSeconds: number
  summary: string
  keyIdeas: { title: string; explanation: string; timestampSeconds?: number }[]
  claims: { claim: string; timestampSeconds?: number }[]
  frameworks: { name: string; explanation: string }[]
  actionItems: { action: string; timestampSeconds?: number }[]
  notableMoments: { description: string; timestampSeconds: number }[]
}

const text = (value: unknown, max: number): string | undefined =>
  typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) || undefined : undefined
const record = (value: unknown): value is Record<string, unknown> =>
  Boolean(value && typeof value === 'object' && !Array.isArray(value))

export const videoSectionSchema: Record<string, unknown> = {
  type: 'object', additionalProperties: false,
  required: ['summary', 'keyIdeas', 'claims', 'frameworks', 'actionItems', 'notableMoments'],
  properties: {
    summary: { type: 'string' },
    keyIdeas: { type: 'array', items: { type: 'object', properties: { title: { type: 'string' }, explanation: { type: 'string' }, timestampSeconds: { type: 'number' } }, required: ['title', 'explanation'] } },
    claims: { type: 'array', items: { type: 'object', properties: { claim: { type: 'string' }, timestampSeconds: { type: 'number' } }, required: ['claim'] } },
    frameworks: { type: 'array', items: { type: 'object', properties: { name: { type: 'string' }, explanation: { type: 'string' } }, required: ['name', 'explanation'] } },
    actionItems: { type: 'array', items: { type: 'object', properties: { action: { type: 'string' }, timestampSeconds: { type: 'number' } }, required: ['action'] } },
    notableMoments: { type: 'array', items: { type: 'object', properties: { description: { type: 'string' }, timestampSeconds: { type: 'number' } }, required: ['description', 'timestampSeconds'] } },
  },
}

export function groundToChunk(value: unknown, chunk: TranscriptChunk): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < chunk.start - 1 || value > chunk.end + 1) return undefined
  const nearest = chunk.segments.reduce<number | undefined>((best, segment) =>
    best === undefined || Math.abs(segment.start - value) < Math.abs(best - value) ? segment.start : best, undefined)
  return nearest !== undefined && Math.abs(nearest - value) <= 6 ? nearest : undefined
}

export function validateVideoSection(input: unknown, chunk: TranscriptChunk): VideoSectionAnalysis | undefined {
  if (!record(input)) return undefined
  const summary = text(input.summary ?? input.tldr, 1_000)
  if (!summary) return undefined
  const items = (name: string, limit: number, field: string, extra?: string) => {
    const raw = input[name]
    if (!Array.isArray(raw) || raw.length > limit * 2) return undefined
    return raw.slice(0, limit).flatMap((value) => {
      if (!record(value)) return []
      const main = text(value[field], 300)
      const secondary = extra ? text(value[extra], 600) : undefined
      if (!main || (extra && !secondary)) return []
      const timestampSeconds = groundToChunk(value.timestampSeconds ?? value.timestamp, chunk)
      return [{ [field]: main, ...(secondary ? { [extra!]: secondary } : {}),
        ...(timestampSeconds !== undefined ? { timestampSeconds } : {}) }]
    })
  }
  const keyIdeas = items('keyIdeas', 5, 'title', 'explanation')
  const claims = items('claims', 5, 'claim')
  const frameworks = items('frameworks', 3, 'name', 'explanation')
  const actionItems = items('actionItems', 4, 'action')
  const notableMoments = items('notableMoments', 4, 'description')
  if (!keyIdeas || !claims || !frameworks || !actionItems || !notableMoments) return undefined
  return { startSeconds: chunk.start, endSeconds: chunk.end, summary,
    keyIdeas: keyIdeas as VideoSectionAnalysis['keyIdeas'], claims: claims as VideoSectionAnalysis['claims'],
    frameworks: frameworks as VideoSectionAnalysis['frameworks'], actionItems: actionItems as VideoSectionAnalysis['actionItems'],
    notableMoments: notableMoments.filter((item) => item.timestampSeconds !== undefined) as VideoSectionAnalysis['notableMoments'] }
}
