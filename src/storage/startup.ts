/** Decides what the app opens with. Sample data is the last resort, never a fallback for errors. */
import { demoWorkspace } from '../data/demo'
import type { Ctx } from '../domain/types'
import type { LegacyStorage } from './legacy'
import { StorageError, type Snapshot, type StoredRecord, type WorkspaceStorage } from './types'

export type Startup =
  | { kind: 'ready'; record: StoredRecord; notice?: string }
  /** Usable in memory, but the first save did not succeed. */
  | { kind: 'unsaved'; snapshot: Snapshot; error: StorageError; legacy: boolean }
  /** Saved data may exist but cannot be used. Nothing has been changed. */
  | { kind: 'unreadable'; reason: string; raw: string | null; corrupt: boolean }

export const startUp = async (
  storage: WorkspaceStorage,
  legacy: LegacyStorage,
  ctx: Ctx,
): Promise<Startup> => {
  let loaded
  try {
    await storage.initializeDatabase()
    loaded = await storage.loadWorkspace()
  } catch (e) {
    const reason = e instanceof Error ? e.message : String(e)
    return { kind: 'unreadable', reason, raw: null, corrupt: false }
  }
  if (loaded.kind === 'ok') {
    // Finish a migration that was interrupted after its save.
    const left = legacy.read()
    const { workspaceId, updatedAt } = loaded.record.workspace
    if (
      left.kind === 'ok' &&
      left.snapshot.workspace.workspaceId === workspaceId &&
      left.snapshot.workspace.updatedAt <= updatedAt
    ) {
      legacy.discard()
    }
    return { kind: 'ready', record: loaded.record }
  }
  if (loaded.kind === 'corrupt') {
    return { kind: 'unreadable', reason: loaded.reason, raw: loaded.raw, corrupt: true }
  }

  const old = legacy.read()
  if (old.kind === 'corrupt') {
    return { kind: 'unreadable', reason: old.reason, raw: old.raw, corrupt: true }
  }
  const migrating = old.kind === 'ok'
  const snapshot = migrating
    ? old.snapshot
    : { workspace: demoWorkspace(ctx), sampleBanner: true }
  try {
    const saved = await storage.saveWorkspace(snapshot, 0)
    if (!migrating) return { kind: 'ready', record: saved }
    // The old copy goes only after the new one has been read back intact.
    const check = await storage.loadWorkspace()
    if (
      check.kind !== 'ok' ||
      JSON.stringify(check.record.workspace) !== JSON.stringify(snapshot.workspace)
    ) {
      throw new StorageError('failed', 'Your workspace could not be moved to the new storage yet.')
    }
    legacy.discard()
    return {
      kind: 'ready',
      record: check.record,
      ...(old.usedDrive && {
        notice: 'Google Drive is no longer used. Your workspace now saves on this device.',
      }),
    }
  } catch (e) {
    const error = e instanceof StorageError ? e : new StorageError('failed', String(e))
    if (error.kind === 'conflict') {
      // Another tab finished starting up first. Use what it saved.
      const theirs = await storage.loadWorkspace().catch(() => null)
      if (theirs?.kind === 'ok') return { kind: 'ready', record: theirs.record }
    }
    return { kind: 'unsaved', snapshot, error, legacy: migrating }
  }
}
