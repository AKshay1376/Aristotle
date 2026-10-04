import type { TranscriptChunk } from '../src/ai/chunking'

export interface VideoCoverage {
  analyzedStartSeconds: number
  analyzedEndSeconds: number
  transcriptDurationSeconds: number
  coverageRatio: number
}

export function calculateVideoCoverage(chunks: TranscriptChunk[], completed: boolean[],
  transcriptDurationSeconds: number): VideoCoverage {
  const covered = chunks.filter((_, index) => completed[index])
  // Charge each section up to the next section's start so quiet gaps are not lost.
  // A section with no completed analysis contributes no time to coverage.
  const weights = chunks.map((chunk, index) => Math.max(0,
    (chunks[index + 1]?.start ?? chunk.end) - chunk.start))
  const totalSeconds = weights.reduce((sum, seconds) => sum + seconds, 0)
  const coveredSeconds = weights.reduce((sum, seconds, index) => sum + (completed[index] ? seconds : 0), 0)
  const totalSegments = chunks.reduce((sum, chunk) => sum + chunk.segments.length, 0)
  const coveredSegments = covered.reduce((sum, chunk) => sum + chunk.segments.length, 0)
  return {
    analyzedStartSeconds: covered.length ? Math.min(...covered.map((chunk) => chunk.start)) : 0,
    analyzedEndSeconds: covered.length ? Math.max(...covered.map((chunk) => chunk.end)) : 0,
    transcriptDurationSeconds,
    coverageRatio: totalSeconds ? coveredSeconds / totalSeconds :
      totalSegments ? coveredSegments / totalSegments : 0,
  }
}
