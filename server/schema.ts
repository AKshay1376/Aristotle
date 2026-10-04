const optionalTime = { type: ['number', 'null'] }
const optionalText = { type: ['string', 'null'] }

const item = (properties: Record<string, unknown>) => ({
  type: 'object',
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
})

export const videoAnalysisSchema = {
  type: 'object',
  properties: {
    tldr: { type: 'string' },
    keyIdeas: { type: 'array', items: item({
      title: { type: 'string' },
      explanation: { type: 'string' },
      timestamp: optionalTime,
    }) },
    frameworks: { type: 'array', items: item({
      name: { type: 'string' },
      explanation: { type: 'string' },
      timestamp: optionalTime,
    }) },
    claims: { type: 'array', items: item({
      claim: { type: 'string' },
      context: optionalText,
      timestamp: optionalTime,
    }) },
    actionItems: { type: 'array', items: item({
      action: { type: 'string' },
      reason: optionalText,
      timestamp: optionalTime,
    }) },
    highlights: { type: 'array', items: item({
      title: { type: 'string' },
      explanation: { type: 'string' },
      timestamp: { type: 'number' },
    }) },
  },
  required: ['tldr', 'keyIdeas', 'frameworks', 'claims', 'actionItems', 'highlights'],
  additionalProperties: false,
} as const
