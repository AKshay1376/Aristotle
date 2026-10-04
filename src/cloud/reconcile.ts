export type VersionChoice = 'local' | 'remote' | 'deleted'

/** Newest timestamp wins; a delete marker remains a version, not an absent item. */
export function chooseVersion(localAt: number, remoteAt: number, deletedAt: number,
  hasLocal: boolean, hasRemote: boolean): VersionChoice {
  if (deletedAt > Math.max(localAt, remoteAt)) return 'deleted'
  if (hasRemote && remoteAt >= localAt) return 'remote'
  if (hasLocal) return 'local'
  return 'deleted'
}
