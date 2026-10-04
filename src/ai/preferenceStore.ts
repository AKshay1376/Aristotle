import { DEFAULT_AI_PREFERENCES, validateAIPreferences, type AIPreferences } from './providerPreferences'

const STORAGE_KEY = 'atreus_ai_preferences_v1'

export async function readAIPreferences(): Promise<AIPreferences> {
  if (typeof chrome === 'undefined' || !chrome.storage?.local) return DEFAULT_AI_PREFERENCES
  try { return validateAIPreferences((await chrome.storage.local.get(STORAGE_KEY))[STORAGE_KEY]) ?? DEFAULT_AI_PREFERENCES }
  catch { return DEFAULT_AI_PREFERENCES }
}

export async function saveAIPreferences(preferences: AIPreferences): Promise<void> {
  const value = validateAIPreferences(preferences)
  if (!value) throw new Error('Invalid AI preference.')
  await chrome.storage.local.set({ [STORAGE_KEY]: value })
}

export async function aiRequestHeaders(): Promise<Record<string, string>> {
  return { 'X-Atreus-AI-Preference': encodeURIComponent(JSON.stringify(await readAIPreferences())) }
}
