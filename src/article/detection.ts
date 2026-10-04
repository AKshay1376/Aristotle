export type ArticleSignals = {
  articleChars: number
  articleParagraphs: number
  mainChars: number
  mainParagraphs: number
  mainHeadings: number
  ogArticle: boolean
  schemaArticle: boolean
  publicationMetadata: boolean
}

const excludedHosts = /(^|\.)(x\.com|twitter\.com|facebook\.com|instagram\.com|reddit\.com|linkedin\.com|youtube\.com|flipkart\.com|myntra\.com|ajio\.com|nike\.com|amazon\.[a-z.]+|adidas\.[a-z.]+|puma\.[a-z.]+)$/i
const excludedPaths = /\/(search|results|feed|dashboard|app|admin|login|account|cart|checkout|product|products|category|categories)(\/|$)/i
const documentationPath = /\/(docs?|guides?|learn|manual|reference|tutorials?)(\/|$)/i

export function isArticlePage(url: string, signals: ArticleSignals): boolean {
  let parsed: URL
  try { parsed = new URL(url) } catch { return false }
  if (excludedHosts.test(parsed.hostname) || excludedPaths.test(parsed.pathname) || parsed.searchParams.has('q')) return false
  const substantialArticle = signals.articleChars >= 350 && signals.articleParagraphs >= 2
  const supportedMetadata = signals.ogArticle || signals.schemaArticle
  if (supportedMetadata && Math.max(signals.articleChars, signals.mainChars) >= 250) return true
  if (substantialArticle) return true
  if (documentationPath.test(parsed.pathname) && signals.mainChars >= 800 && signals.mainParagraphs >= 3 &&
    signals.mainHeadings >= 2) return true
  return signals.mainChars >= 1_200 && signals.mainParagraphs >= 4 && signals.mainHeadings >= 2 &&
    signals.publicationMetadata
}
