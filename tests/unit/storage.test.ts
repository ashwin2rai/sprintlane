import { describe, expect, it, vi } from 'vitest'
import { demoWorkspace } from '../../src/data/demo'
import * as ops from '../../src/domain/operations'
import type { Workspace } from '../../src/domain/types'
import type { AppStore } from '../../src/state/store'
import { Autosave } from '../../src/storage/autosave'
import { DB_NAME, DB_VERSION, indexedDbStorage, KEY, STORE, upgrade } from '../../src/storage/indexeddb'
import { StorageError, type Snapshot, type StoredRecord } from '../../src/storage/types'
import { Browser, settled, testCtx } from './helpers'

const busyWorkspace = (): Workspace => {
  const ctx = testCtx()
  let w = demoWorkspace(ctx)
  const [s1, s2] = w.sprints
  w = ops.deleteTicket(w, w.tickets[2]!.id, ctx)
  w = ops.placeTicket(w, w.tickets[2]!.id, 'todo', 0, ctx)
  return ops.closeSprint(w, s1!.id, s2!.id, ctx)
}

/** Direct access, as a different release or a fault might leave things. */
const raw = (browser: Browser, version: number | undefined, value?: unknown) =>
  new Promise<void>((resolve, reject) => {
    const open = browser.factory.open(DB_NAME, version)
    open.onupgradeneeded = () => {
      if (!open.result.objectStoreNames.contains(STORE)) open.result.createObjectStore(STORE)
    }
    open.onerror = () => reject(open.error as Error)
    open.onsuccess = () => {
      const tx = open.result.transaction(STORE, 'readwrite')
      if (value !== undefined) tx.objectStore(STORE).put(value, KEY)
      tx.oncomplete = () => {
        open.result.close()
        resolve()
      }
    }
  })

describe('startup', () => {
  it('gives a first visitor the sample once, stored straight away', async () => {
    const browser = new Browser()
    const { startup } = await browser.visit()
    expect(startup).toMatchObject({ kind: 'ready', record: { sampleBanner: true, revision: 1 } })
    const first = await browser.saved()
    expect(first.tickets).toHaveLength(14)
    const again = await browser.visit()
    expect(again.store.get().workspace).toEqual(first)
  })
  it('keeps an emptied workspace empty', async () => {
    const browser = new Browser()
    const { store } = await browser.visit()
    await store.clearWorkspace()
    const again = await browser.visit()
    expect(again.store.get().workspace.tickets).toEqual([])
    expect(again.store.get().sampleBanner).toBe(false)
  })
  it('settles on one sample when two tabs start together', async () => {
    const browser = new Browser()
    const [a, b] = await Promise.all([browser.visit(), browser.visit()])
    expect(a.store.get().workspace).toEqual(b.store.get().workspace)
  })
  it.each([
    ['invalid', { workspace: { schemaVersion: 1 }, revision: 4 }],
    ['from a future schema', { workspace: { schemaVersion: 99 }, revision: 4 }],
    ['not a record', 'junk'],
  ])('neither replaces nor reseeds data that is %s', async (_name, value) => {
    const browser = new Browser()
    await raw(browser, 1, value)
    const { startup, store } = await browser.visit()
    expect(startup).toMatchObject({ kind: 'unreadable', corrupt: true })
    store.commit('x', (w, c) => ops.createTicket(w, { title: 'x', sprintId: null }, c))
    expect(await browser.storage().loadWorkspace()).toMatchObject({ kind: 'corrupt' })
    // Only the user's explicit choice replaces it.
    expect(await store.clearWorkspace()).toBe(true)
    expect((await browser.saved()).tickets).toEqual([])
  })
  it('reports blocked storage, and still works in memory if asked to', async () => {
    const browser = new Browser()
    const storage = indexedDbStorage({
      factory: () => {
        throw new DOMException('no', 'SecurityError')
      },
    })
    const { startup, store } = await browser.visit(storage)
    expect(startup).toMatchObject({ kind: 'unreadable', corrupt: false })
    expect(store.get().workspace.tickets).toEqual([])
    await store.clearWorkspace()
    await settled(store)
    expect(store.get()).toMatchObject({ unreadable: null, save: { phase: 'failed' } })
  })
})

describe('moving from the localStorage release', () => {
  it('moves everything, drops Drive details and removes the old copy last', async () => {
    const browser = new Browser()
    const workspace = busyWorkspace()
    browser.setLegacy(workspace, { drive: { fileId: 'f' }, dirty: true, sampleBanner: false })
    const { startup, store } = await browser.visit()
    expect(startup).toMatchObject({ kind: 'ready', notice: expect.stringContaining('Drive') })
    expect(store.get().workspace).toEqual(workspace)
    expect(await browser.saved()).toEqual(workspace)
    expect(browser.local.size).toBe(0)
    expect((await browser.visit()).store.get().toast).toBeNull()
  })
  it('keeps the old copy until a save succeeds', async () => {
    const browser = new Browser()
    const workspace = busyWorkspace()
    browser.setLegacy(workspace)
    const storage = browser.storage()
    const save = storage.saveWorkspace
    storage.saveWorkspace = () => Promise.reject(new StorageError('quota', 'Full.'))
    const { store } = await browser.visit(storage)
    await settled(store)
    expect(store.get()).toMatchObject({ workspace, save: { phase: 'failed' } })
    expect(browser.local.size).toBe(1)
    storage.saveWorkspace = save
    store.retrySave()
    await settled(store)
    expect(browser.local.size).toBe(0)
    expect(await browser.saved()).toEqual(workspace)
  })
  it('never lets an old copy replace newer IndexedDB data', async () => {
    const browser = new Browser()
    const { store } = await browser.visit()
    const current = store.get().workspace
    browser.setLegacy(busyWorkspace())
    expect((await browser.visit()).store.get().workspace).toEqual(current)
  })
  it('leaves unreadable old data untouched', async () => {
    const browser = new Browser()
    browser.local.set('sprintlane:workspace', '{broken')
    const { startup } = await browser.visit()
    expect(startup).toMatchObject({ kind: 'unreadable', raw: '{broken' })
    expect(browser.local.size).toBe(1)
    expect(await browser.storage().loadWorkspace()).toEqual({ kind: 'empty' })
  })
})

describe('closing the page mid-save', () => {
  const add = (store: AppStore, title: string) =>
    store.commit('x', (w, c) => ops.createTicket(w, { title, sprintId: null }, c))
  const last = (w: Workspace) => w.tickets.at(-1)!.title

  /** A page whose writes stop reaching the disk, then goes away. */
  const dyingPage = async (browser: Browser) => {
    const { storage, store } = await browser.visit()
    storage.saveWorkspace = () => new Promise(() => {})
    add(store, 'unfinished')
    store.handOverUnsaved()
  }

  it('finishes the save on the next visit and leaves nothing behind', async () => {
    const browser = new Browser()
    await dyingPage(browser)
    expect(last(await browser.saved())).not.toBe('unfinished')
    const { store } = await browser.visit()
    expect(last(store.get().workspace)).toBe('unfinished')
    await settled(store)
    expect(last(await browser.saved())).toBe('unfinished')
    expect(browser.local.size).toBe(0)
  })
  it('asks when another tab has saved since', async () => {
    const browser = new Browser()
    const other = (await browser.visit()).store
    await dyingPage(browser)
    add(other, 'theirs')
    await settled(other)
    const { store } = await browser.visit()
    await settled(store)
    expect(store.get().save.phase).toBe('conflict')
    expect(last(await browser.saved())).toBe('theirs')
    expect(browser.local.size).toBe(1)
    await store.useOtherTab()
    expect(last(store.get().workspace)).toBe('theirs')
    expect(browser.local.size).toBe(0)
  })
  it('writes nothing when everything is already saved', async () => {
    const browser = new Browser()
    const { store } = await browser.visit()
    add(store, 'done')
    await settled(store)
    store.handOverUnsaved()
    expect(browser.local.size).toBe(0)
  })
})

describe('database', () => {
  it('opens a database upgraded by a newer release without losing data', async () => {
    const browser = new Browser()
    const workspace = busyWorkspace()
    await browser.storage().saveWorkspace({ workspace, sampleBanner: false }, 0)
    await raw(browser, 2)
    expect(await browser.saved()).toEqual(workspace)
  })
  it('gets out of the way of an upgrade, then carries on', async () => {
    const browser = new Browser()
    const storage = browser.storage()
    const snapshot = { workspace: busyWorkspace(), sampleBanner: false }
    await storage.saveWorkspace(snapshot, 0)
    await raw(browser, 2) // would hang if the open connection did not close
    expect((await storage.saveWorkspace(snapshot, 1)).revision).toBe(2)
  })
  it('keeps the data when upgrading an older database', async () => {
    const browser = new Browser()
    const workspace = busyWorkspace()
    await browser.storage().saveWorkspace({ workspace, sampleBanner: false }, 0)
    // What the next release will do: open at a higher version with our upgrade steps.
    await new Promise<void>((resolve, reject) => {
      const open = browser.factory.open(DB_NAME, DB_VERSION + 1)
      open.onupgradeneeded = (e) => upgrade(open.result, e.oldVersion)
      open.onerror = () => reject(open.error as Error)
      open.onsuccess = () => {
        open.result.close()
        resolve()
      }
    })
    expect(await browser.saved()).toEqual(workspace)
  })
  it('rolls back a write that loses the revision check', async () => {
    const browser = new Browser()
    const storage = browser.storage()
    const workspace = busyWorkspace()
    await storage.saveWorkspace({ workspace, sampleBanner: false }, 0)
    const stale = { workspace: { ...workspace, tickets: [] }, sampleBanner: false }
    await expect(storage.saveWorkspace(stale, 0)).rejects.toMatchObject({ kind: 'conflict' })
    expect(await browser.saved()).toEqual(workspace)
  })
  it('asks for protection only when it does not have it', async () => {
    const factory = () => new Browser().factory
    const persist = vi.fn(() => Promise.resolve(true))
    let persisted = false
    const storage = indexedDbStorage({
      factory,
      manager: { persist, persisted: () => Promise.resolve(persisted) },
    })
    expect(await storage.getStorageStatus()).toEqual({ persistent: false })
    expect(persist).not.toHaveBeenCalled()
    expect(await storage.requestPersistence()).toEqual({ persistent: true })
    persisted = true
    await storage.requestPersistence()
    expect(persist).toHaveBeenCalledTimes(1)
    const unsupported = indexedDbStorage({ factory })
    expect(await unsupported.requestPersistence()).toEqual({ persistent: null })
  })
})

describe('autosave', () => {
  it('stores rapid changes in order, ending with the newest', async () => {
    const browser = new Browser()
    const { store } = await browser.visit()
    for (let i = 0; i < 60; i++) {
      store.commit('x', (w, c) => ops.createTicket(w, { title: `n${i}`, sprintId: null }, c))
      if (i % 7 === 0) await new Promise((r) => setTimeout(r, 1))
    }
    await settled(store)
    const saved = await browser.saved()
    expect(saved).toEqual(store.get().workspace)
    expect(saved.tickets.slice(-60).map((t) => t.title)).toEqual(
      Array.from({ length: 60 }, (_, i) => `n${i}`),
    )
  })
  it('runs one write at a time and skips states that are already out of date', async () => {
    const started: string[] = []
    let finish = () => {}
    const storage = {
      ...new Browser().storage(),
      saveWorkspace: (s: Snapshot, expected: number | 'any') => {
        started.push(s.workspace.workspaceId)
        return new Promise<StoredRecord>((resolve) => {
          finish = () => resolve({ ...s, revision: Number(expected) + 1, savedAt: '', writer: '' })
        })
      },
    }
    const autosave = new Autosave(storage, 0, () => {})
    const snap = (workspaceId: string) =>
      ({ workspace: { workspaceId }, sampleBanner: false }) as Snapshot
    autosave.schedule(snap('a'))
    autosave.schedule(snap('b'))
    autosave.schedule(snap('c'))
    expect(started).toEqual(['a'])
    finish()
    await vi.waitFor(() => expect(started).toEqual(['a', 'c']))
    finish()
    await vi.waitFor(() => expect(autosave.pending).toBe(false))
  })
})
