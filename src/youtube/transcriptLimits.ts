// Bound memory and local HTTP payloads. Exceeding a limit fails extraction instead of returning a prefix.
export const MAX_TRANSCRIPT_SEGMENTS = 50_000
export const MAX_TRANSCRIPT_CHARACTERS = 1_500_000
export const MAX_TRANSCRIPT_SEGMENT_CHARACTERS = 10_000
export const MAX_CAPTION_RESPONSE_CHARACTERS = 8_000_000
