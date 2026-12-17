import { IDBFactory } from 'fake-indexeddb'
import type { Ctx, Workspace } from '../../src/domain/types'
import { AppStore } from '../../src/state/store'
import { indexedDbStorage } from '../../src/storage/indexeddb'
import { handoverStore } from '../../src/storage/handover'
import { LEGACY_KEY, legacyStorage } from '../../src/storage/legacy'
import { startUp } from '../../src/storage/startup'
import type { WorkspaceStorage } from '../../src/storage/types'

/** Deterministic clock (one second per read) and IDs. */
export const testCtx = (): Ctx => {
  let time = Date.parse('2026-01-05T09:00:00.000Z')
  let id = 0
  return {
    now: () => new Date((time += 1000)).toISOString(),
    newId: (prefix) => `${prefix}-${String(++id).padStart(4, '0')}`,
  }
}

/** One browser profile: its IndexedDB and localStorage outlive any number of visits. */
export class Browser {
  factory = new IDBFactory()
  local = new Map<string, string>()
  private ctx = testCtx()

  storage = (channel?: BroadcastChannel) =>
    indexedDbStorage({ factory: () => this.factory, channel, now: this.ctx.now })
  private localStorage = () =>
    ({
      getItem: (k: string) => this.local.get(k) ?? null,
      setItem: (k: string, v: string) => void this.local.set(k, v),
      removeItem: (k: string) => void this.local.delete(k),
    }) as unknown as Storage
  legacy = legacyStorage(this.localStorage)
  handover = handoverStore(this.localStorage)
  setLegacy(workspace: unknown, extra: object = {}) {
    this.local.set(LEGACY_KEY, JSON.stringify({ workspace, ...extra }))
  }

  async visit(storage: WorkspaceStorage = this.storage()) {
    const startup = await startUp(storage, this.legacy, this.handover, this.ctx)
    const store = new AppStore(storage, this.legacy, this.handover, this.ctx, startup)
    return { startup, storage, store }
  }

  async saved(): Promise<Workspace> {
    const result = await this.storage().loadWorkspace()
    if (result.kind !== 'ok') throw new Error(`nothing readable is stored: ${result.kind}`)
    return result.record.workspace
  }
}

export const settled = async (store: AppStore) => {
  while (store.get().save.phase === 'saving') await new Promise((r) => setTimeout(r, 1))
}
