import type { KeyboardEvent, RefObject } from 'react'
import Icon from './Icon'

type ComposerProps = {
  value: string
  onChange: (value: string) => void
  onSend: () => void
  inputRef: RefObject<HTMLTextAreaElement | null>
  busy?: boolean
}

export default function Composer({ value, onChange, onSend, inputRef, busy = false }: ComposerProps) {
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      onSend()
    }
  }

  return (
    <form onSubmit={(event) => { event.preventDefault(); onSend() }} className="composer-shell material-reflection rounded-2xl p-2">
      <label htmlFor="chat-input" className="sr-only">Message Aristotle</label>
      <textarea id="chat-input" ref={inputRef} rows={1} value={value} onChange={(event) => onChange(event.target.value)} onKeyDown={onKeyDown} placeholder="Ask Aristotle about this source..." className="max-h-36 min-h-10 w-full resize-y bg-transparent px-2 py-1.5 text-[12px] leading-relaxed text-slate-100 focus:outline-none" />
      <div className="flex items-center justify-between px-1 pb-0.5">
        <span className="text-[10px] text-slate-400" role={busy ? 'status' : undefined}>{busy ? 'Thinking · next question will queue' : 'Enter to send · Shift+Enter for a new line'}</span>
        <button type="submit" disabled={!value.trim()} aria-label={busy ? 'Queue question' : 'Send message'} className="composer-send flex size-9 shrink-0 items-center justify-center rounded-xl transition-colors disabled:cursor-not-allowed">
          <Icon name="send" className="size-4" />
        </button>
      </div>
    </form>
  )
}
