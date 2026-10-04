import { useEffect, useRef, useState } from 'react'
import type { ChatMessage } from '../ask/types'
import { chatAnswerDraft } from '../saved/create'
import type { SavedInsightDraft, SavedSource } from '../saved/types'
import { seekToTimestamp } from '../youtube/seekToTimestamp'
import type { ApplyTarget } from '../apply/create'
import { scrollToArticleSection } from '../article/scroll'
import { scrollToXPost } from '../x/scroll'
import KnowledgeExplanation from './KnowledgeExplanation'
import { answerExplanation } from '../knowledge/adapters'
import MultiSourceAnswerView from './MultiSourceAnswerView'

type ChatProps = {
  messages: ChatMessage[]
  status: 'idle' | 'waiting' | 'thinking'
  error?: string
  localServerOffline?: boolean
  tabId?: number
  videoId?: string
  pageUrl?: string
  source?: SavedSource
  onSaveAnswer?: (draft: SavedInsightDraft) => Promise<unknown>
  isSaved?: (draft: SavedInsightDraft) => boolean
  onApplyAnswer?: (target: ApplyTarget) => void
}

export default function Chat({ messages, status, error, localServerOffline, tabId, videoId, pageUrl, source, onSaveAnswer, isSaved, onApplyAnswer }: ChatProps) {
  const endRef = useRef<HTMLDivElement>(null)
  const [seekError, setSeekError] = useState('')
  const [savingId, setSavingId] = useState<string>()

  useEffect(() => { setSeekError('') }, [videoId])
  useEffect(() => {
    if (messages.length) endRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [messages.length, status, error])
  if (!messages.length) return null

  const onSeek = (seconds: number) => {
    if (tabId === undefined || !videoId) {
      setSeekError('The current video is no longer available.')
      return
    }
    void seekToTimestamp(tabId, videoId, seconds).then((ok) => {
      setSeekError(ok ? '' : 'Could not seek the current video.')
    })
  }

  return (
    <section aria-label="Chat messages" className="space-y-2.5 border-t border-white/[0.08] pt-4">
      {messages.map((message) => {
        const savedDraft = source && !message.multiSource ? chatAnswerDraft(source, message) : undefined
        return (
        <div key={message.id} className={message.role === 'user'
          ? 'chat-question ml-auto max-w-[92%] rounded-2xl rounded-br-md border px-3 py-2.5 text-[12px] leading-[1.55] text-slate-100 break-words'
          : 'chat-answer max-w-[96%] rounded-2xl rounded-bl-md border px-3 py-2.5 text-[12px] leading-[1.6] text-slate-200 break-words'}>
          {message.projectName && <p className="mb-1 text-[10px] text-indigo-200">Project context: {message.projectName}{message.projectMemoryStatus === 'included' ? ' · Memory included' : message.projectMemoryStatus === 'no_matches' ? ' · No matching Project Memory' : ''}</p>}
          {message.role === 'assistant' && message.emailClassifications ? <div className="space-y-2" aria-label="Email classifications">
            <p className="ui-kicker text-slate-400">Visible email classifications · {message.emailClassifications.length}</p>
            {message.emailClassifications.length ? message.emailClassifications.map((item, index) => <div key={`${item.sender}:${item.subject}:${index}`}
              className="rounded-lg border border-[var(--at-border)] px-2.5 py-2">
              <div className="flex items-start justify-between gap-2"><strong className="min-w-0 break-words text-slate-100">{item.subject}</strong>
                <span className="shrink-0 rounded-full bg-[var(--accent-soft)] px-1.5 py-0.5 text-[10px] text-indigo-100">{item.category}</span></div>
              <p className="mt-0.5 text-slate-400">{item.sender}</p><p className="mt-1">{item.intent}</p>
              {(item.requiresReply || item.actionRequired) && <p className="mt-1 text-indigo-200">
                {[item.requiresReply && 'Reply needed', item.actionRequired && 'Action required'].filter(Boolean).join(' · ')}</p>}
            </div>) : <p>No visible emails could be classified.</p>}
          </div> : message.role === 'assistant' && message.multiSource ?
            <MultiSourceAnswerView answer={message.multiSource} messageId={message.id}
              onApply={onApplyAnswer?()=>onApplyAnswer({kind:'synthesis',answer:message.multiSource!}):undefined} /> :
            message.role === 'assistant' ? <KnowledgeExplanation data={answerExplanation(message.id, message)} source={source}
            tabId={tabId} videoId={videoId} onSave={onSaveAnswer} isSaved={isSaved} onApply={onApplyAnswer}>
            <p>{message.content}</p></KnowledgeExplanation> : <p>{message.content}</p>}
          {message.role === 'assistant' && Boolean(message.timestamps?.length) && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {message.timestamps?.map(({ seconds, label }) => (
                <button key={seconds} type="button" onClick={() => onSeek(seconds)} aria-label={`Seek video to ${label}`}
                  className="reference-pill px-2 py-0.5 font-medium tabular-nums">
                  {label}
                </button>
              ))}
            </div>
          )}
          {message.role === 'assistant' && Boolean(message.sections?.length) && <div className="mt-2 flex flex-wrap gap-1.5">
            {message.sections?.map(({ heading, anchorId }) => anchorId && tabId !== undefined && pageUrl
              ? <button key={heading} type="button" onClick={() => {
                void scrollToArticleSection(tabId, pageUrl, anchorId).then((ok) => {
                  setSeekError(ok ? '' : 'Could not locate that article section.')
                })
              }} className="reference-pill px-2 py-0.5">{heading}</button>
              : <span key={heading} className="text-[10px] text-slate-500">{heading}</span>)}
          </div>}
          {message.role === 'assistant' && Boolean(message.posts?.length) && <div className="mt-2 flex flex-wrap gap-1.5">
            {message.posts?.map(({ id, label }) => <button key={id} type="button" onClick={() => {
              if (tabId === undefined || !pageUrl) return
              void scrollToXPost(tabId, pageUrl, id).then((ok) => setSeekError(ok ? '' : 'Could not locate that visible post.'))
            }} className="reference-pill px-2 py-0.5">{label}</button>)}
          </div>}
          {savedDraft && <div className="flex items-center gap-3">
          {onSaveAnswer && <button type="button" disabled={savingId === message.id || Boolean(isSaved?.(savedDraft))}
            onClick={() => {
              setSavingId(message.id)
              void onSaveAnswer(savedDraft).finally(() => setSavingId((current) => current === message.id ? undefined : current))
            }}
            className="mt-2 text-[10px] font-medium text-indigo-200 hover:text-indigo-100 disabled:cursor-default disabled:text-slate-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-400">
            {isSaved?.(savedDraft) ? 'Saved ✓' : savingId === message.id ? 'Saving...' : 'Save answer'}
          </button>}
          {onApplyAnswer && <button type="button" onClick={() => onApplyAnswer({ kind: 'chat',
            title: savedDraft.title, content: savedDraft.content, source: savedDraft.source,
            ...(savedDraft.timestamp ? { timestamp: savedDraft.timestamp.seconds } : {}),
            ...(message.timestamps?.length ? { timestamps: message.timestamps.map((item) => item.seconds) } : {}) })}
            className="mt-2 text-[10px] font-medium text-indigo-200 hover:text-indigo-100">Apply to Project</button>}
          </div>}
        </div>
      )})}
      {status !== 'idle' && <p role="status" className="px-1 text-[11px] text-slate-400">
        {status === 'waiting' ? 'Reading source…' : 'Generating answer…'}
      </p>}
      {(seekError || (error && !(localServerOffline && /AI server.*(?:unavailable|offline)|server connection/i.test(error)))) &&
        <p role="alert" className="px-1 text-[11px] leading-relaxed text-amber-200">{seekError || error}</p>}
      <div ref={endRef} aria-hidden="true" />
    </section>
  )
}
