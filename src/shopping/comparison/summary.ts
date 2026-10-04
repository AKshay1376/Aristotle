import type { ProductComparison } from './types'

export function comparisonSummary(comparison: ProductComparison): string {
  const current = comparison.currentProduct
  const rows = comparison.matches.slice(0, 8).map(({ candidate, matchConfidence }) =>
    `${candidate.retailer}: ${candidate.title} — ${candidate.price?.display ?? 'price unavailable'} (${matchConfidence} match); ${candidate.url}`)
  return [
    `${current.title} at ${current.retailer}: ${current.price?.display ?? 'price unavailable'}`,
    `Compared ${new Date(comparison.comparedAt).toISOString()}. Public listings found: ${comparison.matches.length}.`,
    comparison.lowestPrice ? `Lowest price among comparable listings found: ${comparison.lowestPrice.currency} ${comparison.lowestPrice.amount} at ${comparison.lowestPrice.retailer}.` :
      'No reliable same-currency lowest price found.',
    comparison.currentPriceDifference ? `Potential difference from current price: ${comparison.currentPriceDifference.currency} ${comparison.currentPriceDifference.amount}.` : '',
    ...rows,
  ].filter(Boolean).join('\n').slice(0, 3_900)
}

export function comparisonContext(comparison: ProductComparison): Record<string, unknown> {
  return {
    comparedAt: new Date(comparison.comparedAt).toISOString(), provider: comparison.provider,
    limitation: 'Only listings found by the configured provider. Price and availability may have changed. No currency conversion.',
    current: { title: comparison.currentProduct.title, retailer: comparison.currentProduct.retailer,
      price: comparison.currentProduct.price },
    listings: comparison.matches.slice(0, 8).map(({ candidate, matchConfidence, reasons }) => ({
      retailer: candidate.retailer, title: candidate.title, url: candidate.url, price: candidate.price,
      originalPrice: candidate.originalPrice, availability: candidate.availability,
      variants: candidate.variants, confidence: matchConfidence, reasons,
    })),
    lowestPriceAmongFound: comparison.lowestPrice,
    potentialDifference: comparison.currentPriceDifference,
  }
}
