import { backendHealth } from '../ai/backendTransport'
import AppearanceSettings from './AppearanceSettings'
import { useEffect, useRef, useState } from 'react'
import { aiRequestHeaders, readAIPreferences, saveAIPreferences } from '../ai/preferenceStore'
import { DEFAULT_AI_PREFERENCES, GENERATION_PROVIDERS,
  type AIPreferences, type GenerationTask, type ModelChoice } from '../ai/providerPreferences'
import { backendConfig } from '../config/backend'
import { getLocalServerStatus } from '../ai/serverStatus'

type Model = { provider: string; id: string; displayName: string }
type Health = { models?: Model[]; generationProviders?: Record<string, string> }
const labels: Record<string, string> = {
  gemini: 'Gemini', openai: 'OpenAI', anthropic: 'Anthropic', xai: 'xAI', mistral: 'Mistral',
  groq: 'Groq', openai_compatible: 'Compatible API', ollama: 'Local AI',
}
const taskOptions: { label: string; task: GenerationTask }[] = [
  { label: 'Video analysis', task: 'video_analysis' },
  { label: 'Articles', task: 'article_analysis' },
  { label: 'Ask', task: 'current_source_ask' },
  { label: 'Apply', task: 'apply_to_context' },
  { label: 'Memory Ask', task: 'memory_ask' },
]
const choiceValue = (choice: ModelChoice) => choice.provider === 'auto' ? 'auto' : `${choice.provider}|${choice.model}`

export default function AISettings({ openRequest }: { openRequest?: number }) {
  const [open, setOpen] = useState(false)
  const [advanced, setAdvanced] = useState(false)
  const [preferences, setPreferences] = useState<AIPreferences>(DEFAULT_AI_PREFERENCES)
  const [health, setHealth] = useState<Health>()
  const [healthLoading, setHealthLoading] = useState(false)
  const [error, setError] = useState('')
  const [feedback, setFeedback] = useState('')
  const trigger = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!openRequest) return
    setOpen(true)
    requestAnimationFrame(() => trigger.current?.focus())
  }, [openRequest])

  useEffect(() => {
    if (!open) return
    let active = true
    void readAIPreferences().then((value) => { if (active) setPreferences(value) })
      .catch(() => { if (active) setError('Could not read AI settings.') })
    void loadHealth(() => active)
    return () => { active = false }
  }, [open])

  const loadHealth = async (isCurrent: () => boolean = () => true) => {
    setError('')
    setHealthLoading(true)
    try {
      const headers = await aiRequestHeaders()
      const response = await backendHealth({ credentials: 'omit', redirect: 'error', headers, signal: AbortSignal.timeout(10_000) })
      if (!response.ok) throw new Error('Health check failed')
      const value = await response.json() as Health
      if (isCurrent()) setHealth(value)
    } catch {
      if (isCurrent()) { setHealth(undefined); setError(!backendConfig.production && getLocalServerStatus() === 'offline'
        ? 'AI server offline.' : 'AI provider status unavailable.') }
    } finally {
      if (isCurrent()) setHealthLoading(false)
    }
  }

  const save = (next: AIPreferences) => {
    setPreferences(next)
    setError('')
    setFeedback('')
    void saveAIPreferences(next).then(() => setFeedback('Settings saved.'))
      .catch(() => setError('Could not save AI settings.'))
  }
  const models = health?.models ?? []
  const choose = (value: string): ModelChoice => {
    if (value === 'auto') return { provider: 'auto' }
    const model = models.find((item) => `${item.provider}|${item.id}` === value)
    return model ? { provider: model.provider as ModelChoice['provider'] & typeof GENERATION_PROVIDERS[number], model: model.id }
      : { provider: 'auto' }
  }
  const picker = (choice: ModelChoice, onChange: (choice: ModelChoice) => void, label: string) =>
    <select aria-label={label} value={choiceValue(choice)} disabled={!health}
      onChange={(event) => onChange(choose(event.target.value))}
      className="model-picker glass-soft min-w-0 rounded-lg px-2 py-1 text-[11px]">
      <option value="auto">Auto</option>
      {choice.provider !== 'auto' && !models.some(model => `${model.provider}|${model.id}` === choiceValue(choice)) &&
        <option value={choiceValue(choice)}>{labels[choice.provider] ?? choice.provider} · {choice.model} (saved)</option>}
      {models.map((model) => <option key={`${model.provider}|${model.id}`} value={`${model.provider}|${model.id}`}>
        {labels[model.provider] ?? model.provider} · {model.id}</option>)}
    </select>

  return <div className="relative shrink-0" onKeyDown={(event) => {
    if (event.key === 'Escape' && open) {
      event.preventDefault(); event.stopPropagation(); setOpen(false)
      event.currentTarget.querySelector<HTMLButtonElement>('button')?.focus()
    }
  }}>
    <button ref={trigger} type="button" aria-expanded={open} aria-controls="ai-settings-menu" aria-label="Aristotle settings" onClick={() => setOpen(!open)}
      className="glass-soft min-h-8 rounded-lg px-2.5 py-1 text-[11px]">Settings</button>
    {open && <div id="ai-settings-menu" className="ai-settings-menu glass-strong material-reflection absolute right-0 top-9 z-50 w-[min(21rem,calc(100vw-1.5rem))] rounded-xl p-3">
      <AppearanceSettings />
      <div className="settings-divider" />
      <div className="mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-300">AI providers</div>
      <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px]">
        {GENERATION_PROVIDERS.map((id) => <div key={id} className="flex justify-between gap-1 text-slate-400">
          <span>{labels[id]}</span><span className={['configured', 'available'].includes(health?.generationProviders?.[id] ?? '') ? 'text-emerald-300' : 'text-slate-500'}>
            {healthLoading ? 'Checking…' : error && !health ? 'Unavailable' : health?.generationProviders?.[id] === 'available' ? 'Available' : health?.generationProviders?.[id] === 'configured'
              ? 'Configured' : health?.generationProviders?.[id] === 'temporarily_unavailable' || health?.generationProviders?.[id] === 'offline'
                ? 'Offline' : health?.generationProviders?.[id] === 'model_unavailable' ? 'Model missing' : 'Not configured'}</span>
        </div>)}
      </div>
      <label className="mt-3 flex items-center justify-between gap-2 text-[11px] text-slate-300">
        Default model
        {picker(preferences.default, (choice) => save({ ...preferences, default: choice }), 'Default AI model')}
      </label>
      <label className="mt-2 flex items-center gap-2 text-[11px] text-slate-400">
        <input type="checkbox" checked={preferences.fallbackEnabled}
          onChange={(event) => save({ ...preferences, fallbackEnabled: event.target.checked })} />
        Fall back on supported provider errors
      </label>
      <button type="button" className="mt-2 text-[11px] text-indigo-300" onClick={() => setAdvanced(!advanced)}>
        {advanced ? 'Hide advanced' : 'Advanced task models'}
      </button>
      {advanced && <div className="mt-2 space-y-2">
        {taskOptions.map(({ label, task }) => <label key={task} className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
          {label}{picker(preferences.tasks?.[task] ?? { provider: 'auto' }, (choice) => save({ ...preferences,
            tasks: { ...preferences.tasks, [task]: choice } }), `${label} model`)}
        </label>)}
        <p className="text-[10px] text-slate-500">Embeddings are configured separately on the server.</p>
      </div>}
      {error && <div className="mt-2 flex items-center justify-between gap-2"><p role="alert" className="text-[11px] text-amber-300">{error}</p>
        <button type="button" onClick={() => { void loadHealth() }} className="text-[11px] font-medium text-indigo-200">Retry</button></div>}
      {feedback && <p role="status" className="mt-2 text-[10px] text-emerald-300">{feedback}</p>}
      <p className="mt-2 text-[10px] text-slate-500">Add provider credentials only to the local server .env file.</p>
    </div>}
  </div>
}
