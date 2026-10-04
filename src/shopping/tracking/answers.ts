import type { ProductComparison } from '../comparison/types'
import { historyStats } from './history'
import type { TrackingRecord } from './types'

const money = (currency: string, amount: number) => `${currency} ${amount.toLocaleString()}`

export function answerPriceHistory(question: string, record?: TrackingRecord,
  comparison?: ProductComparison): string | undefined {
  const ask = question.toLowerCase()
  const history = /price history|price trend|gotten cheaper|got cheaper|price drop|dropped|lowest price|lowest recorded|30.day (low|high)|since (i|we) started tracking|since tracking|changed since|price changed|which retailer.*lowest/i.test(ask)
  if (!history) return undefined
  if (/which retailer.*lowest/i.test(ask)) {
    if (comparison?.lowestPrice) return `${comparison.lowestPrice.retailer} has the lowest price among the comparable listings Aristotle found: ${money(comparison.lowestPrice.currency, comparison.lowestPrice.amount)}. Prices may have changed since the comparison.`
    const latest = record?.product.mode === 'lowest_match' ? historyStats(record)?.current : undefined
    if (latest) return `The latest verified lowest-match observation was ${money(latest.currency, latest.amount)} at ${latest.retailer} on ${new Date(latest.capturedAt).toLocaleString()}. Run Compare for a fresh cross-store result.`
    return 'There is no current verified cross-store comparison to identify the lowest retailer. Run Compare first.'
  }
  if (!record) return 'Price tracking has not started for this product and variant. Choose Track price to collect history.'
  const stats = historyStats(record)
  if (!stats) return 'No valid price observations have been recorded yet.'
  if (/30.day low/i.test(ask)) return stats.low30 === undefined ? 'There are no recorded prices from the last 30 days.' :
    `The lowest price recorded in the last 30 days is ${money(stats.current.currency, stats.low30)}. This covers only tracked observations.`
  if (/lowest/i.test(ask)) return `The lowest price recorded since tracking began is ${money(stats.current.currency, stats.lowAll)}. This covers only tracked observations.`
  if (/30.day high/i.test(ask)) return stats.high30 === undefined ? 'There are no recorded prices from the last 30 days.' :
    `The highest price recorded in the last 30 days is ${money(stats.current.currency, stats.high30)}.`
  if (stats.count < 2) return `Only the starting price, ${money(stats.current.currency, stats.current.amount)}, has been recorded. History is still being collected.`
  const change = stats.changePercent
  if (change === undefined) return `The latest recorded price is ${money(stats.current.currency, stats.current.amount)}. A starting baseline is unavailable.`
  const direction = change < 0 ? `down ${Math.abs(change)}%` : change > 0 ? `up ${change}%` : 'unchanged'
  return `The latest recorded price is ${money(stats.current.currency, stats.current.amount)}, ${direction} from the starting price of ${money(stats.current.currency, record.product.baselineAmount!)}. This is based on ${stats.count} recorded observations, most recently checked ${new Date(stats.current.capturedAt).toLocaleString()}.`
}
