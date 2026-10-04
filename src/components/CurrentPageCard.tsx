import Icon from './Icon'
import { useState } from 'react'
import type { CurrentPage } from '../lib/currentPage'
import type { ExtractedPageContent, PageContentState } from '../types/pageContent'
import type { YouTubeTranscriptState } from '../types/youtube'
import type { XThreadDocument } from '../x/types'
import type { ArticleDocument } from '../article/types'
import type { ProductDocument } from '../shopping/types'
import { sourcePresentation } from './sourcePresentation'

type CurrentPageCardProps = {
  page: CurrentPage
  contentStatus: PageContentState['status']
  content?: ExtractedPageContent
  transcriptState: YouTubeTranscriptState
  articleDocument?: ArticleDocument
  productDocument?: ProductDocument
  xDocument?: XThreadDocument
}

export default function CurrentPageCard({ page, contentStatus, content, transcriptState, articleDocument,
  productDocument, xDocument }: CurrentPageCardProps) {
  const [failedFavicon, setFailedFavicon] = useState('')
  const showFavicon = page.faviconUrl && failedFavicon !== page.faviconUrl
  const source = sourcePresentation(page, content, articleDocument, productDocument, xDocument)
  const status = page.status === 'loading' ? 'Connecting' : page.status === 'unavailable' ? 'Unavailable'
    : contentStatus === 'loading' ? 'Reading page' : contentStatus === 'unavailable' ? 'Content unavailable' : 'Connected'

  return (
    <section aria-labelledby="current-page-heading" className="card-surface rounded-2xl px-3.5 py-3">
      <div className="flex min-w-0 items-start gap-2.5">
        <div className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-white/[0.07] bg-white/[0.04] text-indigo-200">
          {showFavicon ? <img src={page.faviconUrl} alt="" className="size-4 object-contain" onError={() => setFailedFavicon(page.faviconUrl || '')} /> : <Icon name="globe" className="size-4" />}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <h2 id="current-page-heading" className="ui-kicker text-indigo-200">{source.kind}</h2>
            <span className={`ui-status shrink-0 ${page.status === 'connected' && contentStatus === 'ready' ? 'ui-status-success'
              : page.status === 'unavailable' || contentStatus === 'unavailable' ? 'ui-status-warning' : ''}`}>{status}</span>
          </div>
          <p className="mt-1 line-clamp-2 break-words text-[13px] font-medium leading-[1.4] text-slate-100" title={source.title}>{source.title}</p>
          <p className="mt-1 truncate text-[11px] text-slate-400" title={source.detail}>{source.detail}</p>
          {page.pageType === 'youtube_video' && <p className="mt-1.5 text-[10px] text-slate-500" aria-live="polite">
            {transcriptState.status === 'ready' ? 'Transcript ready' : transcriptState.status === 'loading'
              ? 'Transcript loading...' : 'Transcript unavailable'}
          </p>}
          {xDocument?.partial && <p className="mt-1.5 text-[10px] text-amber-200">Partial thread · visible posts only</p>}
        </div>
      </div>
    </section>
  )
}
