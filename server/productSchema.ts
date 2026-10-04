const string = { type: 'string' }
const list = { type: 'array', items: string }
const insightList = { type: 'array', items: { type: 'object', properties: { title: string, explanation: string },
  required: ['title', 'explanation'], additionalProperties: false } }
export const productAnalysisSchema = {
  type: 'object', properties: {
    overview: string, strengths: insightList, considerations: insightList, bestFor: list, notIdealFor: list,
    keySpecifications: { type: 'array', items: { type: 'object', properties: { name: string, value: string },
      required: ['name', 'value'], additionalProperties: false } },
    valueNotes: insightList, questionsBeforeBuying: list,
  }, required: ['overview', 'strengths', 'considerations', 'bestFor', 'notIdealFor',
    'keySpecifications', 'valueNotes', 'questionsBeforeBuying'], additionalProperties: false,
} as const
