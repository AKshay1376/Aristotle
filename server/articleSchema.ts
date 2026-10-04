const item = (properties: Record<string, unknown>) => ({ type: 'object', properties,
  required: Object.keys(properties), additionalProperties: false })
const string = { type: 'string' }
const optional = { type: ['string', 'null'] }

export const articleAnalysisSchema = {
  type: 'object',
  properties: {
    tldr: string,
    coreThesis: optional,
    keyIdeas: { type: 'array', items: item({ title: string, explanation: string, section: optional }) },
    arguments: { type: 'array', items: item({ claim: string, reasoning: optional, evidence: optional, section: optional }) },
    frameworks: { type: 'array', items: item({ name: string, explanation: string, section: optional }) },
    examples: { type: 'array', items: item({ title: optional, explanation: string, section: optional }) },
    actionItems: { type: 'array', items: item({ action: string, reason: optional, section: optional }) },
    questionsOrCaveats: { type: 'array', items: item({ title: string, explanation: string, section: optional }) },
  },
  required: ['tldr', 'coreThesis', 'keyIdeas', 'arguments', 'frameworks', 'examples', 'actionItems', 'questionsOrCaveats'],
  additionalProperties: false,
} as const
