const item = (properties: Record<string, unknown>) => ({ type: 'object', properties,
  required: Object.keys(properties), additionalProperties: false })
const string = { type: 'string' }
const optional = { type: ['string', 'null'] }

export const xAnalysisSchema = {
  type: 'object', properties: {
    tldr: string, mainArgument: optional,
    keyIdeas: { type: 'array', items: item({ title: string, explanation: string, postId: optional }) },
    claims: { type: 'array', items: item({ claim: string, context: optional, postId: optional }) },
    frameworks: { type: 'array', items: item({ name: string, explanation: string, postId: optional }) },
    examples: { type: 'array', items: item({ title: optional, explanation: string, postId: optional }) },
    actionItems: { type: 'array', items: item({ action: string, reason: optional, postId: optional }) },
    caveats: { type: 'array', items: item({ title: string, explanation: string, postId: optional }) },
  }, required: ['tldr', 'mainArgument', 'keyIdeas', 'claims', 'frameworks', 'examples', 'actionItems', 'caveats'],
  additionalProperties: false,
} as const
