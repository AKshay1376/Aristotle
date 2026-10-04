import { appearanceTokens, DEFAULT_APPEARANCE, type AppearancePreference } from './themes'

// One sheet per Aristotle root. Important declarations inside the shadow win
// over even important custom properties on the webpage's host element.
export function mountAppearanceStyles(root: ShadowRoot | Document, initial = DEFAULT_APPEARANCE) {
  const sheet = new CSSStyleSheet()
  root.adoptedStyleSheets = [...(root.adoptedStyleSheets ?? []), sheet]
  const host = 'host' in root ? root.host as HTMLElement : root.documentElement
  const selector = 'host' in root ? ':host' : ':root'
  const light = window.matchMedia?.('(prefers-color-scheme: light)')
  const reduced = window.matchMedia?.('(prefers-reduced-transparency: reduce)')
  let preference: AppearancePreference = initial, disposed = false
  const render = () => {
    if (disposed) return
    const tokens = appearanceTokens(preference, { light: light?.matches, reducedTransparency: reduced?.matches,
      backdropSupported: typeof CSS !== 'undefined' && (CSS.supports('backdrop-filter', 'blur(1px)') || CSS.supports('-webkit-backdrop-filter', 'blur(1px)')) })
    sheet.replaceSync(`${selector} { ${Object.entries(tokens).map(([name, value]) => `${name}: ${value} !important;`).join('\n')} }`)
    host.dataset.theme = preference.theme
    host.dataset.glassIntensity = preference.glassIntensity
  }
  light?.addEventListener('change', render)
  reduced?.addEventListener('change', render)
  render()
  return {
    update(next: AppearancePreference) { preference = next; render() },
    dispose() {
      if (disposed) return
      disposed = true
      light?.removeEventListener('change', render); reduced?.removeEventListener('change', render)
      root.adoptedStyleSheets = root.adoptedStyleSheets.filter(value => value !== sheet)
    },
  }
}
