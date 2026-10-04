export type ExplanationMode = 'normal' | 'simple' | 'framework' | 'concept_map' | 'timeline' | 'comparison' | 'process' | 'cards' | 'infographic'
export type SourceReference = { id: string; label: string } & (
  | { kind: 'timestamp'; seconds: number }
  | { kind: 'heading'; anchorId?: string }
  | { kind: 'post'; postId: string }
  | { kind: 'source' | 'fact' | 'memory' | 'analysis' })
export interface KnowledgeNode { id: string; label: string; description?: string; group: string; referenceId: string }
export interface KnowledgeVisualization {
  key: string
  title: string
  summary: string
  nodes: KnowledgeNode[]
  edges: { from: string; to: string; label: string }[]
  references: SourceReference[]
  steps: string[]
  processLabel?: string
  columns: string[]
  rows: { label: string; values: string[]; referenceIds: string[] }[]
}
