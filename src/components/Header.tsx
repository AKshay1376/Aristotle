import Icon from './Icon'
import SettingsLauncher from './SettingsLauncher'

export default function Header({ compact = false, onCommand, settingsRequest }: { compact?: boolean; onCommand?: () => void; settingsRequest?: number }) {
  return (
    <header className="panel-header material-reflection shrink-0 px-3.5 py-3">
      <div className="flex items-center gap-2.5">
        {!compact && <div className="brand-mark flex size-8 shrink-0 items-center justify-center rounded-xl text-indigo-200">
          <Icon name="spark" className="size-4" />
        </div>}
        <div className="min-w-0">
          <h1 className="text-[15px] font-semibold leading-tight tracking-[-0.03em] text-white">{compact ? 'Current source' : 'Aristotle'}</h1>
          {!compact && <p className="mt-0.5 text-[10px] leading-tight text-slate-400">Your intelligence layer for the web.</p>}
        </div>
        {onCommand && <button type="button" onClick={onCommand} aria-label="Open Command Palette"
          title="Command Palette · Alt+Shift+P" className="glass-soft ml-auto rounded-lg px-2 py-1 text-[11px] text-slate-200">Command</button>}
        <SettingsLauncher openRequest={settingsRequest} />
      </div>
    </header>
  )
}
