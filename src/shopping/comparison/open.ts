import { safeListingUrl } from './normalize'

export async function openRetailerListing(raw: unknown): Promise<boolean> {
  const url = safeListingUrl(raw)
  if (!url) return false
  try {
    await chrome.tabs.create({ url })
    return true
  } catch { return false }
}
