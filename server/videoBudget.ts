import { videoAnalysisSchema } from './schema'
import { videoSectionSchema } from './videoSections'
import type { AnalysisProvider } from './providers/types'

// Conservative approximation for mixed-language text, JSON punctuation, and timestamp labels.
export const estimateTokens = (text: string): number => Math.ceil(text.length / 3)

function configured(name: string, fallback: number, min: number, max: number): number {
  const value = Number(process.env[name])
  return Number.isInteger(value) && value >= min && value <= max ? value : fallback
}

export function videoBudget(provider: AnalysisProvider, system: string, metadata: unknown) {
  const safeInputTokens = Math.min(configured('ATREUS_VIDEO_SAFE_INPUT_TOKENS', 24_000, 2_000, 200_000),
    Math.max(2_000, (provider.contextWindowTokens ?? 200_000) - 4_000))
  const chunkTargetTokens = Math.min(configured('ATREUS_VIDEO_CHUNK_TARGET_TOKENS', 14_000, 1_000, 100_000),
    Math.floor(safeInputTokens * 0.75))
  const concurrency = configured('ATREUS_VIDEO_CHUNK_CONCURRENCY', provider.analysisPolicy?.concurrency ?? 1, 1, 2)
  const overhead = estimateTokens(system + JSON.stringify(metadata) + JSON.stringify(videoAnalysisSchema) +
    JSON.stringify(videoSectionSchema)) + 2_000 // prompt, output and safety headroom
  const availableTokens = Math.max(1_000, safeInputTokens - overhead)
  const singlePassChars = Math.min(availableTokens * 3, provider.analysisPolicy?.singlePassMaxChars ?? Infinity)
  const chunkChars = Math.max(1_500, Math.min(chunkTargetTokens * 3,
    availableTokens * 3, provider.analysisPolicy?.chunkChars ?? Infinity))
  return { safeInputTokens, availableTokens, singlePassChars, chunkChars, concurrency, overhead }
}

export function fitsInputBudget(input: unknown, budget: ReturnType<typeof videoBudget>): boolean {
  return estimateTokens(JSON.stringify(input)) <= budget.availableTokens
}
