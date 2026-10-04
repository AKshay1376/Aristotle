import { useState } from 'react'
import type { VideoAnalysisState } from '../ai/types'
import { seekToTimestamp } from '../youtube/seekToTimestamp'
import { analysisDraft } from '../saved/create'
import type { SavedInsightDraft, SavedSource } from '../saved/types'
import type { ApplyTarget } from '../apply/create'
import AnalysisSection from './AnalysisSection'
import InsightCard from './InsightCard'
import { prepareAnalysisDisplay } from './analysisDisplay'
import AnalysisLead from './AnalysisLead'
import StateMessage from './StateMessage'
import KnowledgeExplanation from './KnowledgeExplanation'
import { explanationFromGroups } from '../knowledge/adapters'
import type { TranscriptSegment } from '../types/youtube'

type Props = {
  state: VideoAnalysisState
  tabId?: number
  videoId?: string
  segments?: TranscriptSegment[]
  source?: SavedSource
  onSaveInsight?: (draft: SavedInsightDraft) => Promise<unknown>
  isSaved?: (draft: SavedInsightDraft) => boolean
  onApplyInsight?: (target: ApplyTarget) => void
}

export default function VideoAnalysis({ state, tabId, videoId, segments, source, onSaveInsight, isSaved, onApplyInsight }: Props) {
  const [seekError, setSeekError] = useState('')
  if (state.status === 'idle') return null
  const analysis = state.status === 'ready' ? prepareAnalysisDisplay(state.analysis) : undefined

  const onSeek = (seconds: number) => {
    if (tabId === undefined || !videoId) {
      setSeekError('The video is no longer available to seek.')
      return
    }
    void seekToTimestamp(tabId, videoId, seconds).then((ok) => {
      setSeekError(ok ? '' : 'Could not seek the current video.')
    })
  }

  const insight = (item: { heading: string; body?: string; timestamp?: number }) => {
    const draft = source ? analysisDraft(source, item.heading, item.body, item.timestamp) : undefined
    return <InsightCard key={item.heading} {...item} onSeek={onSeek}
      onSave={draft && onSaveInsight ? () => onSaveInsight(draft) : undefined}
      onApply={draft && source && onApplyInsight ? () => onApplyInsight({ kind: 'insight', title: draft.title,
        content: draft.content, source, ...(item.timestamp !== undefined ? { timestamp: item.timestamp } : {}) }) : undefined}
      saved={draft && isSaved ? isSaved(draft) : false} />
  }

  return (
    <section aria-label="Video analysis" className="card-surface rounded-2xl px-4 py-3.5">
      <h2 className="mb-2 ui-kicker text-slate-400">Understand</h2>
      {state.status === 'loading' && <StateMessage tone="loading">{
        state.progress?.stage === 'preparing' ? 'Preparing transcript…' :
          state.progress?.stage === 'combining' ? 'Combining insights…' :
            state.progress?.stage === 'analyzing' && state.progress.total > 1
              ? `Analyzing video… ${state.progress.completed} / ${state.progress.total} sections`
              : 'Analyzing video…'
      }</StateMessage>}
      {state.status === 'error' && <StateMessage tone="error">{state.message}</StateMessage>}
      {analysis && (
        <KnowledgeExplanation data={explanationFromGroups(videoId || source?.url || 'video', source?.title || 'Video', analysis.tldr,
          { 'Key ideas': analysis.keyIdeas, Frameworks: analysis.frameworks, Claims: analysis.claims, 'Action items': analysis.actionItems, Highlights: analysis.highlights }, { segments })}
          source={source} tabId={tabId} videoId={videoId} onSave={onSaveInsight} isSaved={isSaved} onApply={onApplyInsight}><div>
          <p className="mb-2 text-[11px] text-slate-500">Entire transcript analyzed</p>
          <AnalysisLead text={analysis.tldr} />
          {seekError && <p role="alert" className="border-t border-white/[0.07] py-2 text-xs text-amber-200">{seekError}</p>}
          <AnalysisSection title="Key ideas" count={analysis.keyIdeas.length} initiallyOpen>
            {analysis.keyIdeas.map(insight)}
          </AnalysisSection>
          <AnalysisSection title="Frameworks" count={analysis.frameworks.length}>
            {analysis.frameworks.map(insight)}
          </AnalysisSection>
          <AnalysisSection title="Important claims" count={analysis.claims.length}>
            {analysis.claims.map(insight)}
          </AnalysisSection>
          <AnalysisSection title="Action items" count={analysis.actionItems.length}>
            {analysis.actionItems.map(insight)}
          </AnalysisSection>
          <AnalysisSection title="Highlights" count={analysis.highlights.length}>
            {analysis.highlights.map(insight)}
          </AnalysisSection>
        </div></KnowledgeExplanation>
      )}
    </section>
  )
}
