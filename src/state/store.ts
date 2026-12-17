/** Application state: the workspace, its save state, one undo step and toasts. */
import { demoWorkspace } from '../data/demo'
import { emptyWorkspace } from '../domain/operations'
import { DomainError, type Ctx, type Workspace } from '../domain/types'
import { Autosave, type SaveState } from '../storage/autosave'
import type { HandoverStore } from '../storage/handover'
import type { LegacyStorage } from '../storage/legacy'
import type { Startup } from '../storage/startup'
import { StorageError, type Snapshot, type StoredRecord, type WorkspaceStorage } from '../storage/types'

export interface Toast {
  id: number
  message: string
  undo: boolean
}

interface UndoStep {
  label: string
  before: Workspace
  /** Edits from one open ticket share a group and undo together. */
  group: string | null
}

export interface State extends Snapshot {
  /** Saved data that could not be used. Nothing is written until the user decides. */
  unreadable: { reason: string; raw: string | null; corrupt: boolean } | null
  save: SaveState
  undo: UndoStep | null
  toast: Toast | null
  /** Bumps whenever the whole workspace is swapped. */
  generation: number
}

export class AppStore {
  private state: State
  private listeners = new Set<() => void>()
  private toastId = 0
  private autosave: Autosave
  private legacyPending = false
  private handedOver = false
  private askedForPersistence = false

  constructor(
    private readonly storage: WorkspaceStorage,
    private readonly legacy: LegacyStorage,
    private readonly handover: HandoverStore,
    readonly ctx: Ctx,
    startup: Startup,
  ) {
    const base = { unreadable: null, undo: null, toast: null, generation: 0 }
    const saved: SaveState = { phase: 'saved', message: null, lastSavedAt: null }
    if (startup.kind === 'ready') {
      const { workspace, sampleBanner } = startup.resume?.snapshot ?? startup.record
      const { savedAt } = startup.record
      this.state = {
        ...base,
        workspace,
        sampleBanner,
        save: { ...saved, lastSavedAt: savedAt || null },
        toast: startup.notice ? { id: 0, message: startup.notice, undo: false } : null,
      }
    } else if (startup.kind === 'unsaved') {
      this.state = {
        ...base,
        ...startup.snapshot,
        save: { ...saved, phase: 'failed', message: startup.error.message },
      }
      this.legacyPending = startup.legacy
    } else {
      const { reason, raw, corrupt } = startup
      this.state = {
        ...base,
        workspace: emptyWorkspace(ctx),
        sampleBanner: false,
        unreadable: { reason, raw, corrupt },
        save: saved,
      }
    }
    this.autosave = new Autosave(
      storage,
      startup.kind === 'ready' ? (startup.resume ?? startup.record).revision : 0,
      (patch) => this.onSaveState(patch),
    )
    if (startup.kind === 'unsaved') this.autosave.schedule(startup.snapshot)
    if (startup.kind === 'ready') {
      this.handedOver = startup.resume !== undefined
      if (startup.resume) this.autosave.schedule(startup.resume.snapshot)
      else this.handover.clear()
    }
    storage.onExternalSave((revision) => {
      if (revision > this.autosave.knownRevision) void this.checkForNewer()
    })
  }

  get = (): State => this.state

  subscribe = (fn: () => void) => {
    this.listeners.add(fn)
    return () => void this.listeners.delete(fn)
  }

  private set(patch: Partial<State>) {
    this.state = { ...this.state, ...patch }
    this.listeners.forEach((fn) => fn())
  }

  private onSaveState(patch: Partial<SaveState>) {
    if (patch.phase === 'saved' && this.handedOver) {
      this.handedOver = false
      this.handover.clear()
    }
    if (patch.phase === 'saved' && this.legacyPending) {
      this.legacyPending = false
      this.legacy.discard()
    }
    this.set({ save: { ...this.state.save, ...patch } })
  }

  /** Shows a change at once and queues it for storage. */
  private setPersisted(patch: Partial<State>) {
    this.set(patch)
    if (this.state.unreadable) return
    const { workspace, sampleBanner } = this.state
    this.autosave.schedule({ workspace, sampleBanner })
  }

  /** Anything on screen that is not in storage yet. */
  hasUnsavedChanges = () => this.state.unreadable === null && this.autosave.pending
  retrySave = () => this.autosave.retry()

  /** The page may be about to disappear: leave unfinished saves for the next start. */
  handOverUnsaved = () => {
    if (!this.hasUnsavedChanges()) return
    const { workspace, sampleBanner } = this.state
    this.handedOver = true
    this.handover.write({
      snapshot: { workspace, sampleBanner },
      revision: this.autosave.knownRevision,
      writer: this.storage.writer,
    })
  }

  /**
   * Applies one operation. Its undo step replaces the previous one, so Undo
   * always reverses exactly the latest change. Rule violations become a toast.
   */
  commit(
    label: string,
    operation: (ws: Workspace, ctx: Ctx) => Workspace,
    options: { quiet?: boolean; irreversible?: boolean; group?: string } = {},
  ): boolean {
    const { workspace: before, undo } = this.state
    let workspace: Workspace
    try {
      workspace = operation(before, this.ctx)
    } catch (e) {
      if (!(e instanceof DomainError)) throw e
      this.notify(e.message)
      return false
    }
    if (workspace === before) return true
    const group = options.group ?? null
    const continues = group !== null && undo?.group === group
    this.setPersisted({
      workspace,
      undo: options.irreversible ? null : { label, group, before: continues ? undo.before : before },
      toast: options.quiet
        ? null
        : { id: ++this.toastId, message: label, undo: !options.irreversible },
    })
    if (!this.askedForPersistence) {
      // The first real change is when keeping the data starts to matter.
      this.askedForPersistence = true
      void this.storage.requestPersistence()
    }
    return true
  }

  /** Offers Undo for a finished group of quiet edits, if it is still the latest change. */
  announce(group: string) {
    const { undo } = this.state
    if (undo?.group === group) {
      this.set({ toast: { id: ++this.toastId, message: undo.label, undo: true } })
    }
  }

  undo() {
    const { undo } = this.state
    if (!undo) return
    this.setPersisted({
      workspace: { ...undo.before, updatedAt: this.ctx.now() },
      undo: null,
      toast: { id: ++this.toastId, message: `Undone: ${undo.label}`, undo: false },
    })
  }

  notify(message: string) {
    this.set({ toast: { id: ++this.toastId, message, undo: false } })
  }

  dismissToast(id: number) {
    if (this.state.toast?.id === id) this.set({ toast: null })
  }

  dismissBanner() {
    this.setPersisted({ sampleBanner: false })
  }

  getStorageStatus = () => this.storage.getStorageStatus()

  // ---- whole-workspace replacement ------------------------------------------

  private show(snapshot: Snapshot, sameWorkspace = false) {
    this.set({
      workspace: snapshot.workspace,
      sampleBanner: snapshot.sampleBanner,
      unreadable: null,
      undo: null,
      toast: null,
      generation: this.state.generation + (sameWorkspace ? 0 : 1),
    })
  }

  /**
   * Stores the new workspace first and shows it only once that succeeded, so a
   * failure leaves the current one in place. With nothing readable to protect,
   * the new workspace opens anyway, with the usual unsaved warning.
   */
  private async replace(workspace: Workspace, done: string, sampleBanner = false) {
    const snapshot: Snapshot = { workspace, sampleBanner }
    const { unreadable } = this.state
    try {
      await this.autosave.replace(snapshot, unreadable?.corrupt === true, () => {
        if (this.legacyPending || unreadable?.corrupt) this.legacy.discard()
        this.legacyPending = false
        this.handover.clear()
        this.show(snapshot)
      })
      this.notify(done)
      return true
    } catch (e) {
      const reason = e instanceof Error ? e.message : String(e)
      if (unreadable) {
        this.show(snapshot)
        this.autosave.schedule(snapshot)
      } else if (e instanceof StorageError && e.kind === 'conflict') {
        await this.checkForNewer()
        this.notify(`${reason} Review the latest version, then try again.`)
      } else {
        this.notify(`${reason} Your current workspace is unchanged.`)
      }
      return false
    }
  }

  importWorkspace = (workspace: Workspace, source: string) =>
    this.replace(workspace, `Loaded ${source}`)
  clearWorkspace = () => this.replace(emptyWorkspace(this.ctx), 'Started an empty workspace')
  resetDemo = () => this.replace(demoWorkspace(this.ctx), 'Sample workspace restored', true)

  // ---- other tabs -------------------------------------------------------------

  private async stored(): Promise<StoredRecord | null> {
    const result = await this.storage.loadWorkspace().catch(() => null)
    return result?.kind === 'ok' ? result.record : null
  }

  private take(record: StoredRecord) {
    const same = record.workspace.workspaceId === this.state.workspace.workspaceId
    this.autosave.synced(record)
    this.show(record, same)
  }

  /**
   * Picks up another tab's save. With unsaved work here nothing is taken: the
   * pending write then fails its revision check and the user is asked.
   */
  async checkForNewer() {
    if (this.state.unreadable || this.autosave.pending) return
    const record = await this.stored()
    if (!record || this.autosave.pending || record.revision <= this.autosave.knownRevision) return
    this.take(record)
  }

  async useOtherTab() {
    const record = await this.stored()
    if (record) this.take(record)
    else this.notify('The other version could not be read. Nothing has changed.')
  }

  keepThisTab = () => this.autosave.overwrite()
}
