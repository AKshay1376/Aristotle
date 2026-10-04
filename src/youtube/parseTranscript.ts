import type { TranscriptSegment } from '../types/youtube'
import { MAX_TRANSCRIPT_CHARACTERS, MAX_TRANSCRIPT_SEGMENTS, MAX_TRANSCRIPT_SEGMENT_CHARACTERS } from './transcriptLimits'

const MAX_SEGMENTS = MAX_TRANSCRIPT_SEGMENTS
const MAX_FULL_TEXT = MAX_TRANSCRIPT_CHARACTERS

type Json3Event = {
  tStartMs?: number
  dDurationMs?: number
  segs?: { utf8?: string }[]
}

function normalizeText(value: string) {
  return value.replace(/\s+/g, ' ').trim()
}

function validTime(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
}

export function normalizeSegments(input: TranscriptSegment[]): TranscriptSegment[] {
  const output: TranscriptSegment[] = []
  let textLength = 0

  for (const segment of [...input].sort((a, b) => a.start - b.start)) {
    if (!validTime(segment.start)) continue
    const text = normalizeText(segment.text)
    if (!text) continue
    if (text.length > MAX_TRANSCRIPT_SEGMENT_CHARACTERS) return []

    const previous = output.at(-1)
    const closeToPrevious = previous && segment.start <= previous.start + (previous.duration ?? 5) + 0.25
    if (closeToPrevious && previous.text.toLowerCase() === text.toLowerCase()) continue

    if (textLength + text.length + 1 > MAX_FULL_TEXT || output.length >= MAX_SEGMENTS) return []
    output.push({
      text,
      start: segment.start,
      duration: validTime(segment.duration) ? segment.duration : undefined,
    })
    textLength += text.length + 1
  }

  return output
}

export function parseJson3Transcript(raw: string): TranscriptSegment[] {
  try {
    const parsed = JSON.parse(raw) as { events?: Json3Event[] }
    if (!Array.isArray(parsed.events)) return []

    const segments: TranscriptSegment[] = []
    if (parsed.events.length > MAX_SEGMENTS * 4) return []
    for (const event of parsed.events) {
      if (!event || typeof event !== 'object') continue
      if (!validTime(event.tStartMs) || !Array.isArray(event.segs)) continue
      const text = event.segs.map((part) => typeof part.utf8 === 'string' ? part.utf8 : '').join(' ')
      segments.push({
        text,
        start: event.tStartMs / 1_000,
        duration: validTime(event.dDurationMs) ? event.dDurationMs / 1_000 : undefined,
      })
    }
    return normalizeSegments(segments)
  } catch {
    return []
  }
}

export function parseXmlTranscript(raw: string): TranscriptSegment[] {
  try {
    const xml = new DOMParser().parseFromString(raw, 'application/xml')
    if (xml.querySelector('parsererror')) return []

    const segments: TranscriptSegment[] = []
    const entries = Array.from(xml.querySelectorAll('text,p'))
    if (entries.length > MAX_SEGMENTS * 4) return []
    for (const entry of entries) {
      const isText = entry.tagName === 'text'
      const startValue = entry.getAttribute(isText ? 'start' : 't')
      if (startValue === null) continue
      const start = Number(startValue)
      const durationValue = entry.getAttribute(isText ? 'dur' : 'd')
      const duration = durationValue === null ? undefined : Number(durationValue)
      if (!validTime(start)) continue
      const spans = isText ? [] : Array.from(entry.querySelectorAll('s'))
      segments.push({
        text: spans.length ? spans.map((span) => span.textContent || '').join(' ') : entry.textContent || '',
        start: isText ? start : start / 1_000,
        duration: validTime(duration) ? (isText ? duration : duration / 1_000) : undefined,
      })
    }
    return normalizeSegments(segments)
  } catch {
    return []
  }
}

function parseVttTime(value: string): number | undefined {
  const parts = value.replace(',', '.').split(':')
  if (parts.length !== 2 && parts.length !== 3) return undefined
  const numbers = parts.map(Number)
  if (numbers.some((part) => !Number.isFinite(part) || part < 0)) return undefined
  const seconds = numbers.reduce((total, part) => total * 60 + part, 0)
  return validTime(seconds) ? seconds : undefined
}

function cleanVttText(value: string): string {
  return value
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(?:amp|lt|gt|quot|apos|nbsp);|&#(?:\d+|x[\da-f]+);/gi, (entity) => {
      const named: Record<string, string> = {
        '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'", '&nbsp;': ' ',
      }
      if (named[entity.toLowerCase()]) return named[entity.toLowerCase()]
      const code = entity.startsWith('&#x') ? parseInt(entity.slice(3, -1), 16) : Number(entity.slice(2, -1))
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : entity
    })
}

export function parseVttTranscript(raw: string): TranscriptSegment[] {
  const content = raw.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  if (!content.startsWith('WEBVTT')) return []
  const segments: TranscriptSegment[] = []
  const blocks = content.split(/\n\s*\n/)
  if (blocks.length > MAX_SEGMENTS * 4 + 1) return []
  for (const block of blocks.slice(1)) {
    const lines = block.split('\n')
    const timingIndex = lines.findIndex((line) => line.includes('-->'))
    if (timingIndex < 0) continue
    const match = lines[timingIndex].match(/^\s*(\d{1,2}:\d{2}(?::\d{2})?[.,]\d{1,3})\s*-->\s*(\d{1,2}:\d{2}(?::\d{2})?[.,]\d{1,3})/)
    if (!match) continue
    const start = parseVttTime(match[1])
    const end = parseVttTime(match[2])
    if (start === undefined || end === undefined || end < start) continue
    segments.push({
      text: cleanVttText(lines.slice(timingIndex + 1).join(' ')),
      start,
      duration: Math.round((end - start) * 1_000) / 1_000,
    })
  }
  return normalizeSegments(segments)
}

export function parseTranscript(raw: string): TranscriptSegment[] {
  const content = raw.trim()
  if (content.startsWith('{')) return parseJson3Transcript(content)
  if (content.startsWith('<')) return parseXmlTranscript(content)
  if (content.startsWith('WEBVTT') || content.startsWith('\uFEFFWEBVTT')) return parseVttTranscript(content)
  return []
}

function timestampSeconds(value: unknown): number | undefined {
  if (typeof value !== 'string') return undefined
  const parts = value.split(':').map(Number)
  if (parts.length < 2 || parts.length > 3 || parts.some((part) => !Number.isFinite(part) || part < 0)) return undefined
  return parts.reduce((total, part) => total * 60 + part, 0)
}

export function parsePanelTranscript(raw: string): TranscriptSegment[] {
  try {
    const data = JSON.parse(raw) as unknown
    const segments: TranscriptSegment[] = []
    let visited = 0
    const walk = (value: unknown) => {
      if (!value || typeof value !== 'object' || ++visited > 500_000) return
      if (Array.isArray(value)) {
        for (const item of value) walk(item)
        return
      }
      const object = value as Record<string, unknown>
      const modern = object.transcriptSegmentViewModel as { simpleText?: unknown; timestamp?: unknown } | undefined
      if (modern) {
        const start = timestampSeconds(modern.timestamp)
        if (start !== undefined && typeof modern.simpleText === 'string') segments.push({ text: modern.simpleText, start })
        return
      }
      const legacy = object.transcriptSegmentRenderer as { snippet?: { runs?: { text?: string }[] }; startMs?: unknown } | undefined
      if (legacy) {
        const startMs = Number(legacy.startMs)
        if (Number.isFinite(startMs) && startMs >= 0) {
          segments.push({ text: legacy.snippet?.runs?.map((run) => run.text ?? '').join(' ') ?? '', start: startMs / 1_000 })
        }
        return
      }
      for (const child of Object.values(object)) walk(child)
    }
    walk(data)
    return visited > 500_000 ? [] : normalizeSegments(segments)
  } catch {
    return []
  }
}
