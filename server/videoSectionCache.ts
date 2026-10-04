import { VIDEO_ANALYSIS_VERSION, stableTextHash } from '../src/youtube/normalizeVideo'
import type { TranscriptChunk } from '../src/ai/chunking'
import type { AnalysisProvider } from './providers/types'
import type { VideoSectionAnalysis } from './videoSections'

const sections = new Map<string, VideoSectionAnalysis>()
const completeVideos = new Map<string, VideoSectionAnalysis[]>()
const MAX_CACHED_SECTIONS = 500

export function videoCacheIdentity(videoId: string, hash: string, provider: AnalysisProvider): string {
  return `${VIDEO_ANALYSIS_VERSION}:${provider.providerName ?? 'unknown'}:${provider.modelName ?? 'unknown'}:${videoId}:${hash}`
}

export function sectionCacheKey(identity: string, chunk: TranscriptChunk): string {
  return `${identity}:${chunk.start}:${chunk.end}:${stableTextHash(chunk.text)}`
}

export function readSection(key: string): VideoSectionAnalysis | undefined { return sections.get(key) }

export function saveSection(key: string, value: VideoSectionAnalysis): void {
  if (sections.size >= MAX_CACHED_SECTIONS) sections.delete(sections.keys().next().value!)
  sections.set(key, value)
}

export function saveCompleteSections(identity: string, values: VideoSectionAnalysis[]): void {
  if (completeVideos.size >= 100) completeVideos.delete(completeVideos.keys().next().value!)
  completeVideos.set(identity, values)
}

export function getCompleteSections(identity: string): VideoSectionAnalysis[] | undefined {
  return completeVideos.get(identity)
}
