import Icon from './Icon'

export const suggestedPrompts = [
  'Summarize this page',
  'What are the key ideas?',
  'Explain this simply',
] as const

type SuggestionsProps = { onSelect: (prompt: string) => void }

export default function Suggestions({ onSelect }: SuggestionsProps) {
  return (
    <section aria-labelledby="suggestions-heading">
      <h2 id="suggestions-heading" className="mb-1.5 ui-kicker text-slate-400">Try asking</h2>
      <div className="flex flex-wrap gap-1.5">
        {suggestedPrompts.map((prompt) => (
          <button key={prompt} type="button" onClick={() => onSelect(prompt)} className="suggestion-button inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-left text-[10px] text-slate-300 transition-colors">
            <span>{prompt}</span>
            <Icon name="arrow" className="size-3 shrink-0 text-slate-500" />
          </button>
        ))}
      </div>
    </section>
  )
}
