import { APPEARANCE_KEY, APPEARANCE_NOTICE, restoreAppearance } from '../src/appearance/themes'
import { isSupportedWorkspaceUrl } from '../src/workspace/protocol'

export async function readAppearancePreference() {
  const result = await chrome.storage.local.get(APPEARANCE_KEY)
  return restoreAppearance(result[APPEARANCE_KEY])
}

// Content scripts cannot read trusted local storage. The worker distributes only
// validated public theme IDs to their outer shadow; private frames read local storage.
export function installAppearanceMessages() {
  let delivery = Promise.resolve()
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !changes[APPEARANCE_KEY]) return
    delivery = delivery.then(async () => {
      const tabs = await chrome.tabs.query({}), preference = await readAppearancePreference()
      await Promise.all(tabs.filter(tab => tab.id !== undefined && isSupportedWorkspaceUrl(tab.url))
        .map(tab => chrome.tabs.sendMessage(tab.id!, { type: APPEARANCE_NOTICE, preference }, { frameId: 0 })
          .catch(() => { /* Tabs without a live content script pick up preferences on their next bootstrap. */ })))
    }).catch(() => console.error('[Aristotle appearance] Could not update open workspaces.'))
  })
}
