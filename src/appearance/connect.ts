import { mountAppearanceStyles } from './styles'
import { appearanceStore } from './preferenceStore'

// Called once at each trusted extension entry point, outside the React tree.
// Preferences modify CSS only, so source state and cached analyses keep their identity.
export function connectExtensionAppearance(root: ShadowRoot | Document) {
  const store = appearanceStore(), styles = mountAppearanceStyles(root, store.getSnapshot())
  const unsubscribe = store.subscribe(() => styles.update(store.getSnapshot()))
  void store.initialize().catch(() => console.error('[Aristotle appearance] Could not restore browser-local settings.'))
  return () => { unsubscribe(); styles.dispose() }
}
