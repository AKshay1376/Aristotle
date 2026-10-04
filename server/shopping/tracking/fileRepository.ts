import { readFile, rename, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { TrackingRecord } from '../../../src/shopping/tracking/types'
import type { TrackingRepository } from './repository'

const path = resolve(process.cwd(), '.atreus-tracking.json')
type Data = Record<string, TrackingRecord[]>

export class FileTrackingRepository implements TrackingRepository {
  private queue: Promise<void> = Promise.resolve()
  private async read(): Promise<Data> {
    try { return JSON.parse(await readFile(path, 'utf8')) as Data }
    catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return {}; throw error }
  }
  private async mutate(change: (data: Data) => void): Promise<void> {
    const next = this.queue.then(async () => {
      const data = await this.read()
      change(data)
      const temp = `${path}.${process.pid}.tmp`
      await writeFile(temp, JSON.stringify(data), { mode: 0o600 })
      await rename(temp, path)
    })
    this.queue = next.catch(() => {})
    return next
  }
  async list(ownerId: string): Promise<TrackingRecord[]> { await this.queue; return (await this.read())[ownerId] ?? [] }
  async get(ownerId: string, id: string): Promise<TrackingRecord | undefined> {
    return (await this.list(ownerId)).find((record) => record.product.id === id)
  }
  put(ownerId: string, record: TrackingRecord): Promise<void> {
    if (record.product.ownerId !== ownerId) throw new Error('Tracking owner mismatch.')
    return this.mutate((data) => {
      const list = data[ownerId] ?? []
      const index = list.findIndex((item) => item.product.id === record.product.id)
      if (index >= 0) list[index] = record
      else list.push(record)
      data[ownerId] = list
    })
  }
  remove(ownerId: string, id: string): Promise<void> {
    return this.mutate((data) => { data[ownerId] = (data[ownerId] ?? []).filter((item) => item.product.id !== id) })
  }
}
