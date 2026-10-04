import { isActiveWorkspaceLayout, isLegacyWorkspaceLayout, isPriorWorkspaceLayout, isWorkspaceLayout, UI_PREFERENCE_KEY,
  type LegacyWorkspaceLayout, type PriorWorkspaceLayout, type WorkspaceLayout } from '../src/workspace/layout'
// Deliberately device-local and account-independent. Never contains knowledge or credentials.
export async function readWorkspacePreference(): Promise<WorkspaceLayout | PriorWorkspaceLayout | LegacyWorkspaceLayout | undefined> {
  const result = await chrome.storage.local.get(UI_PREFERENCE_KEY)
  const value: unknown = result[UI_PREFERENCE_KEY]
  return isWorkspaceLayout(value) || isPriorWorkspaceLayout(value) || isLegacyWorkspaceLayout(value) ? value : undefined
}
export async function saveWorkspacePreference(layout: WorkspaceLayout): Promise<void> {
  if (!isActiveWorkspaceLayout(layout)) throw new Error('Invalid workspace preference')
  await chrome.storage.local.set({ [UI_PREFERENCE_KEY]: layout })
}
