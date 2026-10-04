export type SavedSource = {
  type: 'youtube' | 'article' | 'webpage' | 'x' | 'product'
  title: string
  url: string
  videoId?: string
  channel?: string
  productId?: string
  capturedAt?: number
  heading?: string
  anchorId?: string
  postId?: string
}

export type SavedTimestamp = { seconds: number; label: string }

export interface SavedInsight {
  id: string
  title: string
  content: string
  source: SavedSource
  timestamp?: SavedTimestamp
  origin: 'analysis' | 'chat' | 'page'
  projectIds?: string[]
  createdAt: number
  updatedAt?: number
}

export type SavedInsightDraft = Omit<SavedInsight, 'id' | 'createdAt' | 'updatedAt'>
