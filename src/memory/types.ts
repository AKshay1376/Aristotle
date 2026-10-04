export type MemorySourceType = 'saved_insight' | 'applied_result' | 'project_context'
export interface MemoryHit {
  id: string
  title: string
  snippet: string
  sourceType: MemorySourceType
  sourceId: string
  sourceTitle?: string
  sourceUrl?: string
  projectId?: string
  projectName?: string
  timestampSeconds?: number
  origin: string
  similarity: number
  score: number
}
export interface MemorySearchInput {
  query: string
  projectId?: string
  limit?: number
  sourceTypes?: MemorySourceType[]
}
export interface MemoryAnswer { content: string; citations: MemoryHit[] }
