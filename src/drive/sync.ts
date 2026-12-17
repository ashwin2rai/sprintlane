/** Manual save, refresh and conflict rules. Independent of Google and of the UI. */
import { InvalidWorkspaceError, parseWorkspace, serializeWorkspace } from '../domain/validate'
import type { Workspace } from '../domain/types'
import type { AppStore } from '../state/store'
import type { DriveBinding } from '../storage/local'
import { DriveError, type DriveGateway, type RemoteFile } from './gateway'

export interface LoadedFile {
  workspace: Workspace
  binding: DriveBinding
}

const bindingOf = (f: RemoteFile): DriveBinding => ({
  fileId: f.id,
  fileName: f.name,
  revision: f.revision,
})

export class DriveSync {
  /** Exact text of the latest upload, to recognise our own write if its reply was lost. */
  private lastUpload: string | null = null

  constructor(
    private readonly store: AppStore,
    readonly gateway: DriveGateway,
  ) {}

  /** Runs one Drive task at a time and turns failures into visible state. */
  private async run<T>(phase: 'saving' | 'loading', task: () => Promise<T>): Promise<T | null> {
    if (this.store.get().sync.phase !== 'idle') return null
    const { generation } = this.store.get()
    this.store.setSync({ phase, problem: null, message: null })
    try {
      return await task()
    } catch (e) {
      if (!(e instanceof DriveError) && !(e instanceof InvalidWorkspaceError)) throw e
      const kind = e instanceof DriveError ? e.kind : 'network'
      if (kind === 'cancelled') {
        this.store.notify(`${e.message} Nothing changed.`)
      } else if (generation === this.store.get().generation) {
        this.store.setSync({
          problem: kind === 'auth' || kind === 'missing' ? kind : 'error',
          message:
            e instanceof InvalidWorkspaceError
              ? `The Drive file could not be loaded. ${e.message}`
              : e.message,
        })
      }
      return null
    } finally {
      this.store.setSync({ phase: 'idle', session: this.gateway.hasSession() })
    }
  }

  private conflict() {
    this.store.setSync({
      problem: 'conflict',
      message: 'The Drive file changed since this device last loaded or saved it.',
    })
  }

  /**
   * The Save button for a connected file. With pending changes it uploads them;
   * without, it picks up a newer remote version. If both sides changed, nothing
   * is written and a conflict is reported.
   */
  sync(): Promise<'saved' | 'refreshed' | 'current' | null> {
    const pending = this.store.get().dirty
    return this.run(pending ? 'saving' : 'loading', async () => {
      await this.gateway.authorize()
      const { drive, generation } = this.store.get()
      if (!drive) return null
      const stale = () => this.store.get().generation !== generation
      const remote = await this.gateway.stat(drive.fileId)
      const changed = remote.revision !== drive.revision
      if (stale()) return null

      if (changed) {
        const text = await this.gateway.read(drive.fileId)
        if (stale()) return null
        if (text !== this.lastUpload) {
          if (this.store.get().dirty) {
            this.conflict()
            return null
          }
          this.store.replace(parseWorkspace(text), { drive: bindingOf(remote) })
          return 'refreshed'
        }
      }
      if (!this.store.get().dirty) return 'current'
      if (!remote.canEdit) {
        throw new DriveError('readonly', 'You do not have permission to change this file.')
      }

      const snapshot = this.store.get().workspace
      this.lastUpload = serializeWorkspace(snapshot)
      const saved = await this.gateway.update(drive.fileId, this.lastUpload)
      if (stale()) return null
      this.store.markSaved(bindingOf(saved), snapshot)
      return 'saved'
    })
  }

  /** Creates a new private file from current work and makes it the save target. */
  createFile(name: string): Promise<true | null> {
    return this.run('saving', async () => {
      await this.gateway.authorize()
      const { workspace: snapshot, generation } = this.store.get()
      const text = serializeWorkspace(snapshot)
      const file = await this.gateway.create(name, text)
      if (this.store.get().generation !== generation) return null
      this.lastUpload = text
      this.store.markSaved(bindingOf(file), snapshot)
      return true
    })
  }

  /** Opens Google's picker and validates the choice. Nothing is replaced yet. */
  chooseFile(): Promise<LoadedFile | null> {
    return this.run('loading', async () => {
      await this.gateway.authorize()
      const picked = await this.gateway.pick()
      return picked && this.fetchFile(picked.id)
    })
  }

  /** Fetches the connected file so the user can confirm replacing local work with it. */
  fetchConnected(): Promise<LoadedFile | null> {
    return this.run('loading', async () => {
      await this.gateway.authorize()
      const { drive } = this.store.get()
      return drive && this.fetchFile(drive.fileId)
    })
  }

  private async fetchFile(id: string): Promise<LoadedFile> {
    // Metadata first: a write in between then shows up as a conflict, never as a lost change.
    const file = await this.gateway.stat(id)
    return { workspace: parseWorkspace(await this.gateway.read(id)), binding: bindingOf(file) }
  }

  disconnect() {
    this.gateway.endSession()
    this.lastUpload = null
    this.store.disconnect()
  }
}
