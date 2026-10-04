const item = (properties: Record<string, unknown>) => ({
  type: 'object', properties, required: Object.keys(properties), additionalProperties: false,
})

export const appliedContextSchema = {
  type: 'object',
  properties: {
    summary: { type: 'string' },
    applications: { type: 'array', items: item({
      title: { type: 'string' }, explanation: { type: 'string' }, sourceTimestamp: { type: ['number', 'null'] },
    }) },
    experiments: { type: 'array', items: item({
      title: { type: 'string' }, action: { type: 'string' }, reason: { type: ['string', 'null'] },
      successMetric: { type: ['string', 'null'] },
    }) },
    metrics: { type: 'array', items: { type: 'string' } },
    risksOrCaveats: { type: 'array', items: item({ title: { type: 'string' }, explanation: { type: 'string' } }) },
    nextActions: { type: 'array', items: item({ action: { type: 'string' }, priority: { type: ['string', 'null'] } }) },
  },
  required: ['summary', 'applications', 'experiments', 'metrics', 'risksOrCaveats', 'nextActions'],
  additionalProperties: false,
} as const
