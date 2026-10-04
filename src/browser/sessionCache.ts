/** Session storage is optional outside Chrome and can fail during worker teardown. */
export async function readSessionCache(key: string): Promise<unknown> {
  if (typeof chrome === 'undefined' || !chrome.storage?.session) return undefined
  try { return (await chrome.storage.session.get(key))[key] } catch { return undefined }
}

export async function writeSessionCache(key: string, value: unknown): Promise<void> {
  if (typeof chrome === 'undefined' || !chrome.storage?.session) return
  try { await chrome.storage.session.set({ [key]: value }) } catch { /* In-memory state remains available. */ }
}

export async function removeSessionCache(key: string): Promise<void> {
  if (typeof chrome === 'undefined' || !chrome.storage?.session) return
  try { await chrome.storage.session.remove(key) } catch { /* The next read still validates freshness. */ }
}
