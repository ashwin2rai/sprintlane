/**
 * Saves every change, one write at a time. While a write runs only the newest
 * state waits behind it, so bursts collapse and an older state can never land
 * after a newer one. After a failure the newest state is kept and tried again
 * with the next change or an explicit retry.
 */
import { StorageError, type Snapshot, type StoredRecord, type WorkspaceStorage } from './types'

export interface SaveState {
  phase: 'saved' | 'saving' | 'failed' | 'conflict'
  message: string | null
  lastSavedAt: string | null
}

const asError = (e: unknown) =>
  e instanceof StorageError ? e : new StorageError('failed', String(e))

export class Autosave {
  private waiting: Snapshot | null = null
  private busy = false
  private blocked = false
  private idle: (() => void)[] = []

  constructor(
    private readonly storage: WorkspaceStorage,
    private revision: number,
    private readonly report: (state: Partial<SaveState>) => void,
  ) {}

  /** True while something is not safely stored. */
  get pending() {
    return this.busy || this.waiting !== null
  }
  get knownRevision() {
    return this.revision
  }

  schedule(snapshot: Snapshot) {
    this.waiting = snapshot
    // After a conflict the user decides first; the newest state waits here.
    if (!this.busy && !this.blocked) void this.drain()
  }

  retry() {
    if (this.waiting && !this.busy && !this.blocked) void this.drain()
  }

  /** The user chose this tab's version over the other tab's. */
  overwrite() {
    this.blocked = false
    if (this.waiting && !this.busy) void this.drain('any')
  }

  /** This tab now shows `record`, which is what is stored. */
  synced(record: StoredRecord) {
    this.waiting = null
    this.blocked = false
    this.revision = record.revision
    this.report({ phase: 'saved', message: null, lastSavedAt: record.savedAt })
  }

  /**
   * Stores a whole new workspace, then calls `apply` before any other write can
   * start. If storing fails, nothing has changed and the error is thrown.
   */
  async replace(snapshot: Snapshot, overwrite: boolean, apply: () => void) {
    while (this.busy) await new Promise<void>((resolve) => this.idle.push(resolve))
    this.busy = true
    try {
      // In a conflict the user has been told of the other version, then confirmed this.
      const expected = overwrite || this.blocked ? 'any' : this.revision
      const record = await this.storage.saveWorkspace(snapshot, expected)
      this.synced(record)
      apply()
    } finally {
      this.release()
      this.retry()
    }
  }

  private release() {
    this.busy = false
    this.idle.splice(0).forEach((resolve) => resolve())
  }

  private async drain(first?: 'any') {
    this.busy = true
    let expected: number | 'any' = first ?? this.revision
    this.report({ phase: 'saving' })
    while (this.waiting) {
      const snapshot: Snapshot = this.waiting
      this.waiting = null
      try {
        const record = await this.storage.saveWorkspace(snapshot, expected)
        this.revision = record.revision
        expected = record.revision
        if (!this.waiting) {
          this.report({ phase: 'saved', message: null, lastSavedAt: record.savedAt })
        }
      } catch (e) {
        const error = asError(e)
        this.waiting ??= snapshot
        this.blocked = error.kind === 'conflict'
        this.report({ phase: this.blocked ? 'conflict' : 'failed', message: error.message })
        break
      }
    }
    this.release()
  }
}
