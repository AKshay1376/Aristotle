import type { TrackingRecord } from '../../../src/shopping/tracking/types'

export interface TrackingRepository {
  list(ownerId: string): Promise<TrackingRecord[]>
  get(ownerId: string, id: string): Promise<TrackingRecord | undefined>
  put(ownerId: string, record: TrackingRecord): Promise<void>
  remove(ownerId: string, id: string): Promise<void>
}
