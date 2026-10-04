import type { TranscriptSegment } from '../types/youtube'

export interface TranscriptChunk {
  start: number
  end: number
  text: string
  segments: TranscriptSegment[]
}

export function formatTimestamp(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds))
  const hours = Math.floor(whole / 3_600)
  const minutes = Math.floor((whole % 3_600) / 60)
  const remaining = whole % 60
  return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${String(remaining).padStart(2, '0')}`
    : `${minutes}:${String(remaining).padStart(2, '0')}`
}

export function chunkTranscript(segments: TranscriptSegment[], maxChars = 12_000,
  chapterStarts: number[] = []): TranscriptChunk[] {
  if (!Number.isInteger(maxChars) || maxChars < 1_500) throw new Error('Chunk size is too small')
  const chunks: TranscriptChunk[] = []
  let lines: string[] = []
  let length = 0
  let start = 0
  let end = 0
  let grouped: TranscriptSegment[] = []
  const chapters = new Set(chapterStarts.filter((time) => Number.isFinite(time) && time >= 0))
  const flush = () => {
    if (lines.length) chunks.push({ start, end, text: lines.join('\n'), segments: grouped })
    lines = []
    grouped = []
    length = 0
  }
  for (const segment of segments) {
    const text = segment.text.replace(/\s+/g, ' ').trim()
    if (!text || !Number.isFinite(segment.start) || segment.start < 0) continue
    const line = `[${formatTimestamp(segment.start)}] ${text}`
    const previous = grouped.at(-1)
    const pause = previous ? segment.start - (previous.start + (previous.duration ?? 0)) : 0
    if (lines.length && (length + line.length + 1 > maxChars ||
      (length >= maxChars * 0.75 && (pause > 5 || chapters.has(segment.start))))) flush()
    if (!lines.length) start = segment.start
    lines.push(line)
    grouped.push(segment)
    length += line.length + 1
    end = segment.start + (segment.duration ?? 0)
  }
  flush()
  return chunks
}
