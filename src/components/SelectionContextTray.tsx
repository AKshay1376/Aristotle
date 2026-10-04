import type { SelectionContext } from '../selection/types'
type Props = { context: SelectionContext; projectName?: string; onRemove(): void; onRemoveProject(): void; onRemoveNearby(): void; onRetry(): void; error: boolean }
export default function SelectionContextTray({ context,projectName,onRemove,onRemoveProject,onRemoveNearby,onRetry,error }: Props) {
  return <div className="mb-2 min-w-0 text-[11px]" aria-label="Selected text context">
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="text-slate-400">Using:</span>
      <button type="button" className="knowledge-ref" onClick={onRemove} aria-label="Remove selected text context">Selected text ×</button>
      {context.surroundingText && <button type="button" className="knowledge-ref" onClick={onRemoveNearby} aria-label="Remove nearby page context">Nearby page ×</button>}
      {projectName && <button type="button" className="knowledge-ref" onClick={onRemoveProject} aria-label="Remove Project context">{projectName} ×</button>}
      {error && <button type="button" className="knowledge-ref" onClick={onRetry}>Retry explanation</button>}
    </div>
    <p className="mt-1 line-clamp-2 break-words text-slate-300" title={context.text}>“{context.text}”</p>
    <p className="truncate text-[10px] text-slate-400">{context.heading || context.sourceTitle}</p>
  </div>
}
