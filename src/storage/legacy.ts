/**
 * Read-only access to the workspace that earlier releases kept in localStorage.
 * Its Google Drive details are ignored; the workspace itself is all that moves.
 */
import { validateWorkspace } from '../domain/validate'
import type { LoadResult, Snapshot } from './types'

export const LEGACY_KEY = 'sprintlane:workspace'

type LegacyResult =
  | { kind: 'empty' }
  | { kind: 'ok'; snapshot: Snapshot; usedDrive: boolean }
  | Extract<LoadResult, { kind: 'corrupt' }>

export interface LegacyStorage {
  read(): LegacyResult
  /** Only called once the workspace is safely in IndexedDB. */
  discard(): void
}

export const legacyStorage = (storage: () => Storage): LegacyStorage => ({
  read() {
    let raw: string | null
    try {
      raw = storage().getItem(LEGACY_KEY)
    } catch {
      return { kind: 'corrupt', reason: 'This browser is blocking local storage.', raw: null }
    }
    if (raw === null) return { kind: 'empty' }
    try {
      const data = JSON.parse(raw) as Record<string, unknown> | null
      return {
        kind: 'ok',
        snapshot: {
          workspace: validateWorkspace(data?.workspace),
          sampleBanner: data?.sampleBanner === true,
        },
        usedDrive: Boolean(data?.drive),
      }
    } catch (e) {
      return { kind: 'corrupt', reason: e instanceof Error ? e.message : String(e), raw }
    }
  },
  discard() {
    try {
      storage().removeItem(LEGACY_KEY)
    } catch {
      // Harmless: IndexedDB always takes precedence over this copy.
    }
  },
})
