import { formatTimestamp } from '../ai/chunking'
import type { TranscriptSegment } from '../types/youtube'
import { MAX_TRANSCRIPT_CHARACTERS, MAX_TRANSCRIPT_SEGMENTS, MAX_TRANSCRIPT_SEGMENT_CHARACTERS } from './transcriptLimits'

export const VIDEO_ANALYSIS_VERSION = 2

export interface NormalizedVideoTranscript {
  videoId: string
  title: string
  channel?: string
  durationSeconds: number
  segments: TranscriptSegment[]
  fullText: string
  hash: string
}

export function stableTextHash(value: string): string {
  let a = 0x811c9dc5, b = 0x9e3779b9
  for (let index = 0; index < value.length; index++) {
    const code = value.charCodeAt(index)
    a = Math.imul(a ^ code, 0x01000193)
    b = Math.imul(b ^ code, 0x85ebca6b)
  }
  return `${(a >>> 0).toString(16).padStart(8, '0')}${(b >>> 0).toString(16).padStart(8, '0')}`
}

export function normalizeVideoTranscript(videoId: string, title: string, channel: string | undefined,
  input: TranscriptSegment[], knownDurationSeconds?: number): NormalizedVideoTranscript {
  if (!input.length || input.length > MAX_TRANSCRIPT_SEGMENTS) throw new Error('Transcript has no usable content or exceeds the segment limit.')
  const ordered = [...input].sort((left, right) => left.start - right.start)
  const segments: TranscriptSegment[] = []
  let characters = 0
  for (const segment of ordered) {
    if (!Number.isFinite(segment.start) || segment.start < 0 ||
      (segment.duration !== undefined && (!Number.isFinite(segment.duration) || segment.duration < 0))) {
      throw new Error('Transcript contains an invalid timestamp.')
    }
    const text = segment.text.replace(/\s+/g, ' ').trim()
    if (!text) continue
    if (text.length > MAX_TRANSCRIPT_SEGMENT_CHARACTERS) throw new Error('Transcript segment exceeds the supported size; no partial summary was created.')
    const previous = segments.at(-1)
    if (previous && previous.start === segment.start && previous.text === text) continue
    characters += text.length
    if (characters > MAX_TRANSCRIPT_CHARACTERS) throw new Error('Transcript exceeds the supported size; no partial summary was created.')
    segments.push({ text, start: segment.start, ...(segment.duration !== undefined ? { duration: segment.duration } : {}) })
  }
  if (!segments.length) throw new Error('Transcript contains no readable segments.')
  const captionEndSeconds = segments.reduce((max, segment) => Math.max(max, segment.start + (segment.duration ?? 0)), 0)
  if (knownDurationSeconds && knownDurationSeconds >= 1_200 && captionEndSeconds < knownDurationSeconds * 0.8)
    throw new Error('Captions cover only part of this video; no partial summary was created.')
  const durationSeconds = knownDurationSeconds && knownDurationSeconds > captionEndSeconds ? knownDurationSeconds : captionEndSeconds
  const fullText = segments.map((segment) => `[${formatTimestamp(segment.start)}] ${segment.text}`).join('\n')
  const hash = stableTextHash(JSON.stringify(segments.map((segment) => [segment.start, segment.duration ?? null, segment.text])))
  return { videoId, title, channel, durationSeconds, segments, fullText, hash }
}
