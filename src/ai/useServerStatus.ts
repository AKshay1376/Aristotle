import { useSyncExternalStore } from 'react'
import { getLocalServerStatus, subscribeLocalServerStatus } from './serverStatus'

export function useServerStatus() {
  return useSyncExternalStore(subscribeLocalServerStatus, getLocalServerStatus)
}
