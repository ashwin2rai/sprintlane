/** Decides what the app opens with. Sample data is the last resort, never a fallback for errors. */
import { demoWorkspace } from '../data/demo'
import type { Ctx } from '../domain/types'
import type { Handover, HandoverStore } from './handover'
import type { LegacyStorage } from './legacy'
import { StorageError, type Snapshot, type StoredRecord, type WorkspaceStorage } from './types'

export type Startup =
  /** `resume` is newer work that the last page could not finish saving. */
  | { kind: 'ready'; record: StoredRecord; notice?: string; resume?: Handover }
  /** Usable in memory, but the first save did not succeed. */
  | { kind: 'unsaved'; snapshot: Snapshot; error: StorageError; legacy: boolean }
  /** Saved data may exist but cannot be used. Nothing has been changed. */
  | { kind: 'unreadable'; reason: string; raw: string | null; corrupt: boolean }

export const startUp = async (
  storage: WorkspaceStorage,
  legacy: LegacyStorage,
  handover: HandoverStore,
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
    const old = legacy.read()
    const { workspaceId, updatedAt } = loaded.record.workspace
    if (
      old.kind === 'ok' &&
      old.snapshot.workspace.workspaceId === workspaceId &&
      old.snapshot.workspace.updatedAt <= updatedAt
    ) {
      legacy.discard()
    }
    const left = handover.read()
    if (!left) return { kind: 'ready', record: loaded.record }
    // Continue from the stored revision if only that page has saved since. If
    // another one did, keeping the old revision makes the save ask the user.
    const { revision, writer } = loaded.record
    const resume = left.writer === writer ? { ...left, revision } : left
    return { kind: 'ready', record: loaded.record, resume }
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
    : (handover.read()?.snapshot ?? { workspace: demoWorkspace(ctx), sampleBanner: true })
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
