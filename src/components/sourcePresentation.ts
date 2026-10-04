import type { ArticleDocument } from '../article/types'
import type { CurrentPage } from '../lib/currentPage'
import type { ProductDocument } from '../shopping/types'
import type { ExtractedPageContent } from '../types/pageContent'
import type { XThreadDocument } from '../x/types'

export function sourcePresentation(page: CurrentPage, content?: ExtractedPageContent,
  article?: ArticleDocument, product?: ProductDocument, x?: XThreadDocument) {
  if (page.status === 'unavailable') return { kind: 'Current source', title: 'Page unavailable', detail: 'Open a webpage to use Aristotle.' }
  if (content?.url !== page.url) content = undefined
  if (article?.url !== page.url) article = undefined
  if (product?.url !== page.url) product = undefined
  const youtube = page.pageType === 'youtube_video' || page.pageType === 'youtube'
  const xPage = page.pageType.startsWith('x')
  const shopping = page.pageType.startsWith('ecommerce')
  const kind = youtube ? page.pageType === 'youtube_video' ? 'YouTube video' : 'YouTube'
    : xPage ? x?.isThread ? 'X thread' : page.pageType === 'x_post' ? 'X post' : 'X'
      : shopping ? page.pageType === 'ecommerce_product' ? 'Product' : 'Shopping'
        : page.pageType === 'article' ? 'Article' : 'Webpage'
  const title = product?.title || article?.title || content?.youtube?.title || page.title || page.hostname
  const detail = product ? [product.retailer, product.price?.display].filter(Boolean).join(' · ')
    : article ? [article.publication || article.author || page.hostname,
      article.readingTimeMinutes ? `${article.readingTimeMinutes} min read` : undefined].filter(Boolean).join(' · ')
      : x ? [x.authorHandle ? `@${x.authorHandle}` : page.hostname,
        x.isThread ? `${x.posts.length} posts` : undefined].filter(Boolean).join(' · ')
        : youtube ? content?.youtube?.channel || page.hostname : page.hostname
  return { kind, title, detail }
}
