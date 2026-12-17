/** Application state: the workspace, its local recovery copy, one undo step and toasts. */
import { demoWorkspace } from '../data/demo'
import { systemCtx } from '../domain/context'
import { emptyWorkspace } from '../domain/operations'
import { DomainError, type Ctx, type Workspace } from '../domain/types'
import type { DriveBinding, LocalRecord, LocalStore } from '../storage/local'

export type SyncProblem = 'auth' | 'error' | 'conflict' | 'missing'

export interface SyncState {
  phase: 'idle' | 'saving' | 'loading'
  problem: SyncProblem | null
  message: string | null
  /** A Drive session is live in this page. */
  session: boolean
}

export interface Toast {
  id: number
  message: string
  undo: boolean
}

export interface State extends LocalRecord {
  /** Set when saved data could not be read. Nothing is written until the user decides. */
  unreadable: { reason: string; raw: string | null } | null
  storageFailed: boolean
  undo: { label: string; before: Workspace } | null
  toast: Toast | null
  sync: SyncState
  /** Bumps whenever the whole workspace is swapped, so stale async work can tell. */
  generation: number
}

const IDLE: SyncState = { phase: 'idle', problem: null, message: null, session: false }

export class AppStore {
  private state: State
  private listeners = new Set<() => void>()
  private toastId = 0

  constructor(
    private readonly local: LocalStore,
    readonly ctx: Ctx = systemCtx,
  ) {
    this.state = this.load()
  }

  private load(): State {
    const base = {
      unreadable: null,
      storageFailed: false,
      undo: null,
      toast: null,
      sync: IDLE,
      generation: 0,
    }
    const result = this.local.read()
    if (result.kind === 'ok') return { ...base, ...result.record }
    const fresh = { drive: null, dirty: false }
    if (result.kind === 'unreadable') {
      // Never seed over, or write over, data we failed to read.
      return {
        ...base,
        ...fresh,
        workspace: emptyWorkspace(this.ctx),
        sampleBanner: false,
        unreadable: { reason: result.reason, raw: result.raw },
      }
    }
    const record: LocalRecord = {
      ...fresh,
      workspace: demoWorkspace(this.ctx),
      sampleBanner: true,
    }
    return { ...base, ...record, storageFailed: !this.local.write(record) }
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

  private setPersisted(patch: Partial<State>) {
    const next = { ...this.state, ...patch }
    const { workspace, drive, dirty, sampleBanner } = next
    const ok =
      next.unreadable !== null || this.local.write({ workspace, drive, dirty, sampleBanner })
    this.set({ ...patch, storageFailed: !ok })
  }

  retryRead() {
    this.state = this.load()
    this.set({})
  }

  /**
   * Applies one operation. Its undo step replaces the previous one, so Undo
   * always reverses exactly the latest change. Rule violations become a toast.
   */
  commit(
    label: string,
    operation: (ws: Workspace, ctx: Ctx) => Workspace,
    options: { quiet?: boolean; irreversible?: boolean } = {},
  ): boolean {
    const before = this.state.workspace
    let workspace: Workspace
    try {
      workspace = operation(before, this.ctx)
    } catch (e) {
      if (!(e instanceof DomainError)) throw e
      this.notify(e.message)
      return false
    }
    if (workspace === before) return true
    this.setPersisted({
      workspace,
      dirty: this.state.drive !== null,
      undo: options.irreversible ? null : { label, before },
      toast: options.quiet
        ? null
        : { id: ++this.toastId, message: label, undo: !options.irreversible },
    })
    return true
  }

  undo() {
    const { undo, drive } = this.state
    if (!undo) return
    this.setPersisted({
      workspace: { ...undo.before, updatedAt: this.ctx.now() },
      dirty: drive !== null,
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

  /** Swaps the whole workspace. Without a binding the old Drive save target is dropped. */
  replace(workspace: Workspace, options: { drive?: DriveBinding; sample?: boolean } = {}) {
    this.setPersisted({
      workspace,
      drive: options.drive ?? null,
      dirty: false,
      sampleBanner: options.sample ?? false,
      unreadable: null,
      undo: null,
      toast: null,
      sync: { ...IDLE, session: this.state.sync.session },
      generation: this.state.generation + 1,
    })
  }

  startFresh() {
    this.replace(emptyWorkspace(this.ctx))
  }

  resetDemo() {
    this.replace(demoWorkspace(this.ctx), { sample: true })
  }

  dismissBanner() {
    this.setPersisted({ sampleBanner: false })
  }

  setSync(patch: Partial<SyncState>) {
    this.set({ sync: { ...this.state.sync, ...patch } })
  }

  /** Records a successful upload of `snapshot`. Later edits remain pending. */
  markSaved(drive: DriveBinding, snapshot: Workspace) {
    this.setPersisted({ drive, dirty: this.state.workspace !== snapshot })
  }

  disconnect() {
    this.setPersisted({ drive: null, dirty: false, sync: IDLE })
  }

  /** Another tab of this browser changed the shared recovery copy. */
  adopt(record: LocalRecord) {
    const sameTarget = record.drive?.fileId === this.state.drive?.fileId
    this.set({
      ...record,
      unreadable: null,
      undo: null,
      generation:
        sameTarget && record.workspace.workspaceId === this.state.workspace.workspaceId
          ? this.state.generation
          : this.state.generation + 1,
    })
  }
}
