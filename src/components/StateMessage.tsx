type Tone = 'loading' | 'error' | 'empty' | 'offline' | 'partial' | 'success'

export default function StateMessage({ tone, children }: { tone: Tone; children: string }) {
  return <p role={tone === 'error' ? 'alert' : 'status'} className={`ui-feedback ui-feedback-${tone}`}>{children}</p>
}
