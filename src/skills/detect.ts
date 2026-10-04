import type { CurrentPage } from '../lib/currentPage'
import type { PageContentState } from '../types/pageContent'

export type SkillApp = 'generic' | 'youtube' | 'gmail' | 'github' | 'product'
export type SkillPageType = 'generic.page' | 'generic.article' | 'youtube.video' | 'gmail.inbox' |
  'gmail.thread' | 'gmail.search' | 'github.repository' | 'github.file' | 'github.issue' |
  'github.pull_request' | 'product.detail'

export interface DetectedApp {
  app: SkillApp
  pageType: SkillPageType
  confidence: number
  label: string
  metadata?: Record<string, string>
}

const generic = (article = false): DetectedApp => ({ app: 'generic', pageType: article ? 'generic.article' : 'generic.page',
  confidence: 0.5, label: article ? 'Web · Article' : 'Web · Page' })

/** Pure, local detection. No DOM read, extension API, fetch, or backend call. */
export function detectApp(page: CurrentPage, content?: PageContentState): DetectedApp {
  if (page.status !== 'connected') return generic()
  let url: URL
  try { url = new URL(page.url) } catch { return generic() }
  const host = url.hostname.toLowerCase()
  const path = url.pathname
  if (host === 'mail.google.com' && path.startsWith('/mail/')) {
    const fragment = url.hash.slice(1).toLowerCase()
    const search = /^(?:[^/]+\/)?search(?:\/|$)/.test(fragment)
    const segments = fragment.split('/').filter(Boolean)
    const thread = search ? segments.length >= 3 && /^[a-z0-9]{10,}$/i.test(segments.at(-1) || '') :
      segments.length >= 2 && /^[a-z0-9]{10,}$/i.test(segments.at(-1) || '')
    const pageType = search && !thread ? 'gmail.search' : thread ? 'gmail.thread' : 'gmail.inbox'
    return { app: 'gmail', pageType, confidence: 0.9, label: `Gmail · ${pageType === 'gmail.thread' ? 'Thread' : pageType === 'gmail.search' ? 'Search' : 'Inbox'}` }
  }
  if (host === 'github.com') {
    const parts = path.split('/').filter(Boolean)
    if (parts.length >= 2 && !['settings','organizations','topics','trending','notifications','search','features','sponsors'].includes(parts[0])) {
      const view = parts[2]
      const pageType: SkillPageType = view === 'pull' && /^\d+$/.test(parts[3] || '') ? 'github.pull_request' :
        view === 'issues' && /^\d+$/.test(parts[3] || '') ? 'github.issue' :
          (view === 'blob' || view === 'tree') && parts.length >= 5 ? 'github.file' : 'github.repository'
      const label = { 'github.repository': 'Repository', 'github.file': 'File', 'github.issue': 'Issue',
        'github.pull_request': 'Pull Request' }[pageType as 'github.repository' | 'github.file' | 'github.issue' | 'github.pull_request']
      return { app: 'github', pageType, confidence: 0.95, label: `GitHub · ${label}`,
        metadata: { owner: parts[0], repository: parts[1] } }
    }
  }
  if (page.pageType === 'youtube_video') return { app: 'youtube', pageType: 'youtube.video', confidence: 1, label: 'YouTube · Video' }
  if (page.pageType === 'ecommerce_product' && content?.content?.shopping?.product)
    return { app: 'product', pageType: 'product.detail', confidence: 0.95, label: `${page.hostname} · Product` }
  return generic(page.pageType === 'article' || Boolean(content?.content?.article))
}
