import { useEffect, useState, type ReactNode } from 'react'
import { availableModes, modeForSource, validateVisualization } from '../knowledge/validation'
import type { ExplanationMode, KnowledgeNode, KnowledgeVisualization, SourceReference } from '../knowledge/types'
import { analysisDraft } from '../saved/create'
import type { SavedInsightDraft, SavedSource } from '../saved/types'
import type { ApplyTarget } from '../apply/create'
import { seekToTimestamp } from '../youtube/seekToTimestamp'
import { scrollToArticleSection } from '../article/scroll'
import { scrollToXPost } from '../x/scroll'
import { captureStorageScope } from '../cloud/scope'
import KnowledgeModeView from './KnowledgeModeView'

const labels: Record<ExplanationMode, string> = { normal: 'Normal', simple: 'Simple', framework: 'Framework', concept_map: 'Concept Map',
  timeline: 'Timeline', comparison: 'Comparison', process: 'Process', cards: 'Interactive Cards', infographic: 'Infographic' }
type Props = { data: KnowledgeVisualization; children: ReactNode; source?: SavedSource; tabId?: number; videoId?: string
  onSave?: (draft: SavedInsightDraft) => Promise<unknown>; isSaved?: (draft: SavedInsightDraft) => boolean
  onApply?: (target: ApplyTarget) => void; onReference?: (ref: SourceReference) => void
  canOpenReference?: (ref: SourceReference) => boolean
  initialMode?: ExplanationMode }

export default function KnowledgeExplanation({ data: raw, children, source, tabId, videoId, onSave, isSaved, onApply, onReference, canOpenReference, initialMode = 'normal' }: Props) {
  const [selection, setSelection] = useState({ key: raw.key, mode: initialMode })
  const [feedback, setFeedback] = useState<{ key: string; text: string }>()
  const [busy, setBusy] = useState<string>()
  useEffect(() => {
    setSelection((current) => current.key === raw.key ? current : { key: raw.key, mode: 'normal' })
    setBusy(undefined); setFeedback(undefined)
  }, [raw.key])
  const data = validateVisualization(raw, raw.references)
  const modes = data ? availableModes(data) : []
  useEffect(() => {
    const selectMode = (event: Event) => {
      const requested = (event as CustomEvent<ExplanationMode>).detail
      if (data && modes.includes(requested)) setSelection({ key: data.key, mode: requested })
    }
    window.addEventListener('ARISTOTLE_SELECT_VISUAL_MODE', selectMode)
    return () => window.removeEventListener('ARISTOTLE_SELECT_VISUAL_MODE', selectMode)
  }, [data?.key, modes.join(',')])
  if (!data) return <>{children}<p className="text-[10px] text-slate-500">Visual explanation unavailable.</p></>
  const mode = modeForSource(selection, data)
  const tell = (text: string) => setFeedback({ key: data.key, text })
  const reference = (ref?: SourceReference) => {
    if (!ref) return null
    const interactive = (onReference && ref.kind !== 'analysis' && (!canOpenReference || canOpenReference(ref))) || (source && tabId !== undefined &&
      ((ref.kind === 'timestamp' && videoId) || (ref.kind === 'heading' && ref.anchorId) || ref.kind === 'post'))
    const open = async () => {
      if (onReference) { onReference(ref); return }
      if (tabId === undefined || !source) return
      try {
        const ok = ref.kind === 'timestamp' && videoId ? await seekToTimestamp(tabId, videoId, ref.seconds) :
          ref.kind === 'heading' && ref.anchorId ? await scrollToArticleSection(tabId, source.url, ref.anchorId) :
          ref.kind === 'post' ? await scrollToXPost(tabId, source.url, ref.postId) : false
        if (!ok) tell('Could not locate this source reference.')
      } catch (error) { tell(error instanceof Error ? error.message : 'Could not open this source reference.') }
    }
    return interactive ? <button className="knowledge-ref" type="button" onClick={() => void open()} aria-label={`Open source reference: ${ref.label}`}>{ref.label}</button>
      : <span className="knowledge-ref">{ref.label}</span>
  }
  const draftFor = (node: KnowledgeNode) => {
    if (!source) return undefined
    const ref = data.references.find((r) => r.id === node.referenceId)
    return analysisDraft(source, `${node.group}: ${node.label}`,
      [node.description || node.label, `Source: ${source.title}`, ref ? `Reference: ${ref.label}` : ''].filter(Boolean).join('\n'), ref?.kind === 'timestamp' ? ref.seconds : undefined)
  }
  const actions = (node: KnowledgeNode) => {
    const draft = draftFor(node)
    if (!draft) return null
    return <div className="knowledge-actions">
      {onSave && <button type="button" disabled={busy === node.id || !!isSaved?.(draft)} onClick={() => {
        const scope = captureStorageScope()
        setBusy(node.id)
        void onSave(draft).then((result) => { if (scope.isCurrent()) tell(result ? 'Saved knowledge. Available to linked Projects and Memory after sync.' : 'Could not save knowledge.') })
          .catch((error: unknown) => { if (scope.isCurrent()) tell(error instanceof Error ? error.message : 'Could not save knowledge.') }).finally(() => { if (scope.isCurrent()) setBusy(undefined) })
      }}>{isSaved?.(draft) ? 'Saved' : busy === node.id ? 'Saving…' : 'Save'}</button>}
      {onApply && <button type="button" onClick={() => onApply({ kind: 'insight', title: draft.title, content: draft.content, source: draft.source,
        ...(draft.timestamp ? { timestamp: draft.timestamp.seconds } : {}) })}>Apply</button>}
    </div>
  }
  const saveCollection = (kind: 'framework' | 'comparison') => {
    if (!source || !onSave) return
    const scope = captureStorageScope()
    const framework = data.nodes.filter((node) => node.group === 'Frameworks' || node.group === 'Project applications')
    const title = kind === 'framework' ? `Framework: ${data.title}` : data.title
    const content = kind === 'framework' ? framework.map((n) => `${n.label}: ${n.description || n.label}`).join('\n') :
      [data.summary, ...data.rows.map((row) => `${row.label}: ${row.values.map((v, i) => `${data.columns[i]} = ${v}`).join('; ')}`)].join('\n')
    void onSave(analysisDraft(source, title, content)).then((result) => {
      if (scope.isCurrent()) tell(result ? `${kind === 'framework' ? 'Framework' : 'Comparison'} saved as searchable knowledge.` : `Could not save ${kind}.`)
    }).catch(() => { if (scope.isCurrent()) tell(`Could not save ${kind}.`) })
  }
  return <div className="knowledge-explanation">
    <label className="knowledge-selector">Explain as
      <select value={mode} onChange={(e) => { const next=e.target.value as ExplanationMode; setSelection({ key: data.key, mode: next }); setFeedback(undefined)
        window.dispatchEvent(new CustomEvent('ARISTOTLE_VISUAL_MODE_CHANGED',{detail:next})) }}>
        {modes.map((m) => <option key={m} value={m}>{labels[m]}</option>)}
      </select>
    </label>
    <section aria-label={`${labels[mode]} explanation`} className={mode === 'normal' ? undefined : 'knowledge-view'} data-visualization={mode}>
      {mode !== 'normal' && mode !== 'comparison' && mode !== 'infographic' && <p className="knowledge-caption">Selected insights · Normal keeps the full result.</p>}
      <KnowledgeModeView mode={mode} data={data} reference={reference} actions={actions}
        onSaveCollection={source && onSave ? saveCollection : undefined}>{children}</KnowledgeModeView>
    </section>
    {feedback?.key === data.key && <p role="status" className="knowledge-caption">{feedback.text}</p>}
  </div>
}
