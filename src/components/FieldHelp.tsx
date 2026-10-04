import { useId } from 'react'

export default function FieldHelp({ text }: { text: string }) {
  const id = useId()
  return <span className="field-help"><button type="button" aria-label={text} aria-describedby={id}
    onKeyDown={(event) => { if (event.key === 'Escape') {
      event.preventDefault(); event.stopPropagation(); event.currentTarget.blur()
    } }}>ⓘ</button>
    <span id={id} role="tooltip">{text}</span></span>
}
