/**
 * The recovery copy kept in this browser. Device-only facts (Drive binding,
 * unsaved flag, sample banner) sit beside the workspace, never inside it.
 */
import { validateWorkspace } from '../domain/validate'
import type { Workspace } from '../domain/types'

export interface DriveBinding {
  fileId: string
  fileName: string
  /** Fingerprint of the remote content last loaded or saved. */
  revision: string
}

export interface LocalRecord {
  workspace: Workspace
  drive: DriveBinding | null
  /** Local changes not yet in the connected Drive file. */
  dirty: boolean
  sampleBanner: boolean
}

export type ReadResult =
  | { kind: 'empty' }
  | { kind: 'ok'; record: LocalRecord }
  | { kind: 'unreadable'; reason: string; raw: string | null }

export interface LocalStore {
  read(): ReadResult
  /** Returns false when the browser refused to store the data. */
  write(record: LocalRecord): boolean
}

export const RECORD_KEY = 'sprintlane:workspace'
export const THEME_KEY = 'sprintlane:theme'

export const parseRecord = (raw: string): LocalRecord => {
  const data = JSON.parse(raw) as Partial<LocalRecord> | null
  const workspace = validateWorkspace(data?.workspace)
  const d = data?.drive
  return {
    workspace,
    drive:
      d && typeof d.fileId === 'string' && typeof d.revision === 'string'
        ? { fileId: d.fileId, fileName: String(d.fileName), revision: d.revision }
        : null,
    dirty: data?.dirty === true,
    sampleBanner: data?.sampleBanner === true,
  }
}

export const browserStore = (storage: () => Storage): LocalStore => ({
  read() {
    let raw: string | null
    try {
      raw = storage().getItem(RECORD_KEY)
    } catch {
      return { kind: 'unreadable', reason: 'This browser is blocking local storage.', raw: null }
    }
    if (raw === null) return { kind: 'empty' }
    try {
      return { kind: 'ok', record: parseRecord(raw) }
    } catch (e) {
      return { kind: 'unreadable', reason: e instanceof Error ? e.message : String(e), raw }
    }
  },
  write(record) {
    try {
      storage().setItem(RECORD_KEY, JSON.stringify(record))
      return true
    } catch {
      return false
    }
  },
})
