export const xAskSchema = { type: 'object', properties: {
  answer: { type: 'string' }, postIds: { type: 'array', items: { type: 'string' } },
}, required: ['answer', 'postIds'], additionalProperties: false } as const
