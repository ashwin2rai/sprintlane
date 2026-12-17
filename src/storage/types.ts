import type { Workspace } from '../domain/types'

/** What one save carries. The banner flag is device-only and never exported. */
export interface Snapshot {
  workspace: Workspace
  sampleBanner: boolean
}

export interface StoredRecord extends Snapshot {
  /** Counts saves. A tab may only overwrite the revision it last saw. */
  revision: number
  savedAt: string
  /** Identifies the page that saved it. */
  writer: string
}

export type LoadResult =
  | { kind: 'empty' }
  | { kind: 'ok'; record: StoredRecord }
  /** Data exists but fails validation. `raw` is what was found, for export. */
  | { kind: 'corrupt'; reason: string; raw: string | null }

export type StorageErrorKind = 'unavailable' | 'quota' | 'conflict' | 'failed'

export class StorageError extends Error {
  override name = 'StorageError'
  constructor(
    readonly kind: StorageErrorKind,
    message: string,
  ) {
    super(message)
  }
}

export interface StorageStatus {
  /** Whether the browser promises not to evict the data. null = cannot tell. */
  persistent: boolean | null
}

export interface WorkspaceStorage {
  /** This page's identity, stamped on everything it saves. */
  readonly writer: string
  initializeDatabase(): Promise<void>
  loadWorkspace(): Promise<LoadResult>
  /**
   * Atomically replaces the saved workspace, provided `expected` is still the
   * saved revision. 'any' overwrites regardless, for choices the user confirmed.
   */
  saveWorkspace(snapshot: Snapshot, expected: number | 'any'): Promise<StoredRecord>
  getStorageStatus(): Promise<StorageStatus>
  /** Asks the browser to protect the data. Safe to call anywhere. */
  requestPersistence(): Promise<StorageStatus>
  /** Calls back when another tab saves a workspace. */
  onExternalSave(listener: (revision: number) => void): () => void
}
