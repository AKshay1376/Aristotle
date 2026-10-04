import { useState, useSyncExternalStore } from 'react'
import { appearanceStore } from '../appearance/preferenceStore'
import { DEFAULT_APPEARANCE, GLASS_INTENSITIES, THEME_IDS, THEMES, themeName, type AppearancePreference, type GlassIntensity, type ThemeId } from '../appearance/themes'

export default function AppearanceSettings() {
  const store = appearanceStore()
  const preference = useSyncExternalStore(store.subscribe, store.getSnapshot, () => DEFAULT_APPEARANCE)
  const [error, setError] = useState('')
  const save = (next: AppearancePreference) => {
    setError('')
    void store.save(next).catch(() => setError('Could not save appearance. Try selecting it again.'))
  }
  return <section aria-labelledby="appearance-heading" className="appearance-settings">
    <h2 id="appearance-heading" className="ui-kicker mb-2">Appearance</h2>
    <label className="flex items-center justify-between gap-2 text-[12px]">
      Theme
      <select aria-label="Theme" value={preference.theme} className="glass-soft max-w-[65%] rounded-lg px-2 py-1.5"
        onChange={event => save({ ...preference, theme: event.target.value as ThemeId })}>
        {THEME_IDS.map(id => <option key={id} value={id}>{themeName(id)}</option>)}
      </select>
    </label>
    <div className="theme-swatches" role="group" aria-label="Theme previews">
      {THEME_IDS.map(id => <button key={id} type="button" aria-label={`${themeName(id)} theme`}
        aria-pressed={preference.theme === id} onClick={() => save({ ...preference, theme: id })}>
        <span aria-hidden="true" className="theme-swatch" style={{ background: id === 'system' ? 'linear-gradient(90deg, #626975 50%, #eef2f8 50%)' : THEMES[id].swatch }} />
        <span>{themeName(id)}</span><span aria-hidden="true" className="theme-check">{preference.theme === id ? '✓' : ''}</span>
      </button>)}
    </div>
    <div className="mt-3 text-[12px]" id="glass-intensity-label">Glass intensity</div>
    <div className="glass-intensity" role="group" aria-labelledby="glass-intensity-label">
      {GLASS_INTENSITIES.map(id => <button key={id} type="button" aria-pressed={preference.glassIntensity === id}
        onClick={() => save({ ...preference, glassIntensity: id as GlassIntensity })}>{id[0].toUpperCase() + id.slice(1)}</button>)}
    </div>
    <p className="mt-2 text-[11px] text-slate-500">Saved on this browser. System follows device appearance.</p>
    {error && <p role="alert" className="ui-feedback ui-feedback-error mt-2">{error}</p>}
  </section>
}
