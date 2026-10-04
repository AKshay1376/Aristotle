export const reasoningModes = ['synthesize','compare','agreements','disagreements','patterns','action_plan'] as const
export type ReasoningMode = typeof reasoningModes[number]
export type FindingStatus = 'agreement'|'partial_agreement'|'disagreement'|'unknown'
export interface MultiSourceFinding {
  status:FindingStatus;claim:string;explanation:string;sourceIds:string[]
}
export interface MultiSourceReference {
  id:string;title:string;kind:string;url?:string;timestampSeconds?:number
}
export interface MultiSourceAnswer {
  mode:ReasoningMode;summary:string;findings:MultiSourceFinding[];openQuestions:string[];actions:string[]
  sources:MultiSourceReference[]
  coverage:{selected:number;used:number;usedSourceIds:string[];excludedSourceIds:string[];unavailableSourceIds:string[]}
}
