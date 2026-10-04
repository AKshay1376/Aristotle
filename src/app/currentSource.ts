import type { CurrentPage } from '../lib/currentPage'
import type { PageContentState } from '../types/pageContent'

/** Refine tab metadata only when extraction belongs to that exact URL. */
export function currentSourcePage(page: CurrentPage, content: PageContentState): CurrentPage {
  if (content.status !== 'ready' || content.content?.url !== page.url) return page

  const xPage: CurrentPage = page.pageType === 'x_post' && content.content.x?.isThread
    ? { ...page, pageType: 'x_thread' } : page

  if ((page.pageType === 'ecommerce' || page.pageType === 'generic_webpage' || page.pageType === 'article') &&
      content.content.shopping?.kind) {
    return { ...xPage, pageType: content.content.shopping.kind }
  }
  return xPage
}
