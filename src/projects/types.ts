export interface AristotleProject {
  id: string
  name: string
  description?: string
  type?: string
  goals?: string[]
  context?: string
  createdAt: number
  updatedAt: number
}

export type ProjectFields = Pick<AristotleProject, 'name' | 'description' | 'type' | 'goals' | 'context'>
