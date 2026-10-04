import type { ProductAnalysis } from '../shopping/types'
import { clean, uniqueInsights } from './analysisDisplay'

export function prepareProductDisplay(analysis: ProductAnalysis) {
  return {
    overview: clean(analysis.overview),
    strengths: uniqueInsights(analysis.strengths, (item) => item.title, (item) => item.explanation, true),
    considerations: uniqueInsights(analysis.considerations, (item) => item.title, (item) => item.explanation, true),
    bestFor: uniqueInsights(analysis.bestFor, (item) => item, () => '', false),
    notIdealFor: uniqueInsights(analysis.notIdealFor, (item) => item, () => '', false),
    keySpecifications: uniqueInsights(analysis.keySpecifications, (item) => item.name, (item) => item.value, true),
    valueNotes: uniqueInsights(analysis.valueNotes, (item) => item.title, (item) => item.explanation, true),
    questionsBeforeBuying: uniqueInsights(analysis.questionsBeforeBuying, (item) => item, () => '', false),
  }
}
