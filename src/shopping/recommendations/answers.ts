import { compact } from '../comparison/normalize'
import { profileOf } from './profile'
import type { ProductRecommendationResult, Recommendation } from './types'

function named(question: string, result: ProductRecommendationResult): Recommendation[] {
  const text = compact(question)
  return result.recommendations.filter((item) => {
    const title = compact(item.candidate.title)
    return text.includes(title) || title.split(' ').filter((word) => word.length > 3)
      .slice(0, 3).every((word) => text.includes(word))
  })
}

export function answerRecommendations(question: string, result?: ProductRecommendationResult,
  selectedUrls: string[] = []): string | undefined {
  if (!result) return undefined
  const text = compact(question)
  const relevant = /recommend|alternative|option|requirement|tradeoff|better battery|cheapest/i.test(text)
  if (!relevant) return undefined
  const picks = named(question, result)
  const selected = result.recommendations.filter((item) => selectedUrls.includes(item.candidate.url))
  if (/which.*(?:meet|match).*requirements?|all.*requirements?/i.test(text)) {
    return result.recommendations.length ?
      `These found options passed the stated hard filters: ${result.recommendations.map((item) => item.candidate.title).join('; ')}. Check each retailer listing before deciding; unlisted specifications remain unknown.` :
      'No found option passed every stated requirement.'
  }
  if (/battery/i.test(text)) {
    const relevantOptions = selected.length >= 2 ? selected : result.recommendations
    const known = relevantOptions.map((item) => ({ title: item.candidate.title,
      hours: profileOf(item.candidate).numeric.batteryHours })).filter((item) => item.hours !== undefined)
    if (!known.length) return 'The found listings do not provide comparable battery-life figures.'
    known.sort((a, b) => b.hours! - a.hours!)
    return `Among listings with a stated battery-life figure, ${known[0].title} lists ${known[0].hours}h. ` +
      `Other stated figures: ${known.slice(1).map((item) => `${item.title} ${item.hours}h`).join('; ') || 'none'}. ` +
      'A missing figure is unknown, not zero.'
  }
  if (/cheapest|lowest price/i.test(text)) {
    const priced = result.recommendations.filter((item) => item.candidate.price?.currency)
      .sort((a, b) => a.candidate.price!.amount - b.candidate.price!.amount)
    if (!priced.length) return 'No alternative has a verified listed price.'
    const first = priced[0]
    return `${first.candidate.title} is lowest among these found alternatives at ${first.candidate.price!.currency} ${first.candidate.price!.amount.toLocaleString()} from ${first.candidate.retailer}. Prices can change.`
  }
  if (/tradeoff/i.test(text)) {
    const items = picks.length ? picks : selected.length >= 2 ? selected :
      result.recommendations.length === 2 ? result.recommendations : []
    if (!items.length) return 'Name the alternatives you want to compare so I can use their listed facts.'
    return items.map((item) => `${item.candidate.title}: ${item.tradeoffs.join('; ') || 'No specific tradeoff is confirmed by the listing.'}`).join(' ')
  }
  if (/why.*recommend|why.*(?:this|that|one)/i.test(text)) {
    const item = picks[0] ?? (selected.length === 1 ? selected[0] :
      result.recommendations.length === 1 ? result.recommendations[0] : undefined)
    if (!item) return 'Name an alternative so I can explain why it was shown.'
    return `${item.candidate.title} was shown because ${item.reasons.join('; ')}. ` +
      (item.tradeoffs.length ? `Tradeoffs or unverified points: ${item.tradeoffs.join('; ')}.` :
        'The available listing does not establish a specific tradeoff.')
  }
  return undefined
}
