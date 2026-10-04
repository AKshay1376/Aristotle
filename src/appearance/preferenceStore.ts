import { APPEARANCE_KEY, DEFAULT_APPEARANCE, restoreAppearance, validateAppearance, type AppearancePreference } from './themes'

type Storage = Pick<chrome.storage.StorageArea, 'get' | 'set'>
type ChangeEvent = Pick<typeof chrome.storage.onChanged, 'addListener' | 'removeListener'>
const same = (a: AppearancePreference, b: AppearancePreference) => a.theme === b.theme && a.glassIntensity === b.glassIntensity

// Reuses Chrome local UI storage, independently of the account/knowledge scope.
// Subscriptions notify only appearance consumers; App and source hooks are untouched.
export function createAppearanceStore(storage?: Storage, changes?: ChangeEvent) {
  let current = DEFAULT_APPEARANCE, revision = 0, pending = 0
  let initialized: Promise<void> | undefined, queue = Promise.resolve()
  const listeners = new Set<() => void>()
  const publish = (next: AppearancePreference) => {
    if (same(current, next)) return
    current = Object.freeze(next); revision++
    for (const listener of listeners) listener()
  }
  const changed = (items: Record<string, chrome.storage.StorageChange>, area: string) => {
    if (area !== 'local' || !items[APPEARANCE_KEY]) return
    const next = restoreAppearance(items[APPEARANCE_KEY].newValue)
    // An older queued write must not reverse an immediate newer local preview.
    if (!pending || same(current, next)) { revision++; publish(next) }
  }
  return {
    getSnapshot: () => current,
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener) } },
    initialize() {
      if (!initialized) {
        changes?.addListener(changed)
        const before = revision
        initialized = (async () => {
          if (!storage) return
          const result = await storage.get(APPEARANCE_KEY)
          if (before === revision) publish(restoreAppearance(result[APPEARANCE_KEY]))
        })()
      }
      return initialized
    },
    save(value: AppearancePreference) {
      const next = validateAppearance(value)
      if (!next) return Promise.reject(new Error('Invalid appearance preference.'))
      // Explicitly choosing the current default also supersedes an in-flight restore.
      revision++
      pending++; publish(next)
      const operation = queue.catch(() => {}).then(async () => {
        if (!storage) throw new Error('Browser-local settings are unavailable.')
        await storage.set({ [APPEARANCE_KEY]: next })
      }).finally(() => { pending-- })
      queue = operation
      return operation
    },
    dispose() { changes?.removeListener(changed); listeners.clear() },
  }
}

// Lazy: importing Settings during SSR does not access Chrome or install listeners.
let instance: ReturnType<typeof createAppearanceStore> | undefined
export function appearanceStore() {
  return instance ??= createAppearanceStore(typeof chrome === 'undefined' ? undefined : chrome.storage?.local,
    typeof chrome === 'undefined' ? undefined : chrome.storage?.onChanged)
}
