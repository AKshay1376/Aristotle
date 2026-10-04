export const articleAskSchema = {
  type: 'object',
  properties: {
    answer: { type: 'string' },
    sections: { type: 'array', items: { type: 'string' } },
  },
  required: ['answer', 'sections'], additionalProperties: false,
} as const
