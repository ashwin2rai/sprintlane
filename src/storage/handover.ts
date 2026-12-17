/**
 * Safety net for closing the page mid-save. IndexedDB is asynchronous and
 * browsers may abandon its writes when a page goes away, so work that is still
 * unsaved at that moment is put here synchronously. The next start saves it to
 * IndexedDB and removes it. It normally does not exist.
 */
import { validateWorkspace } from '../domain/validate'
import type { Snapshot } from './types'

export const HANDOVER_KEY = 'sprintlane:unsaved'

export interface Handover {
  snapshot: Snapshot
  /** The last revision this page knew to be stored, and which page it was. */
  revision: number
  writer: string
}

export interface HandoverStore {
  read(): Handover | null
  write(handover: Handover): void
  clear(): void
}

export const handoverStore = (storage: () => Storage): HandoverStore => ({
  read() {
    try {
      const data = JSON.parse(storage().getItem(HANDOVER_KEY) ?? 'null') as Handover | null
      if (!data) return null
      return {
        snapshot: {
          workspace: validateWorkspace(data.snapshot.workspace),
          sampleBanner: data.snapshot.sampleBanner === true,
        },
        revision: Number(data.revision) || 0,
        writer: String(data.writer),
      }
    } catch {
      return null
    }
  },
  write(handover) {
    try {
      storage().setItem(HANDOVER_KEY, JSON.stringify(handover))
    } catch {
      // Best effort: the IndexedDB write may still complete.
    }
  },
  clear() {
    try {
      storage().removeItem(HANDOVER_KEY)
    } catch {
      // Nothing was stored in that case either.
    }
  },
})
