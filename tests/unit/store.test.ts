import { beforeEach, describe, expect, it } from 'vitest'
import * as ops from '../../src/domain/operations'
import { activeSprint, lane } from '../../src/domain/selectors'
import type { AppStore } from '../../src/state/store'
import { StorageError } from '../../src/storage/types'
import { Browser, settled } from './helpers'

let browser: Browser
let store: AppStore
const content = () => ({ ...store.get().workspace, updatedAt: '' })
const add = (title: string, s = store) =>
  s.commit('add', (w, c) => ops.createTicket(w, { title, sprintId: null }, c))
const has = (title: string, s = store) => s.get().workspace.tickets.some((t) => t.title === title)

beforeEach(async () => {
  browser = new Browser()
  store = (await browser.visit()).store
})

describe('undo', () => {
  it('reverses a whole sprint closure at once, in storage too', async () => {
    const before = content()
    const [s1, s2] = store.get().workspace.sprints
    store.commit('closed', (w, c) => ops.closeSprint(w, s1!.id, s2!.id, c))
    await settled(store)
    expect(activeSprint(await browser.saved())).toBeUndefined()
    store.undo()
    expect(content()).toEqual(before)
    await settled(store)
    expect(await browser.saved()).toEqual(store.get().workspace)
  })
  it('covers only the latest change and not a replacement or purge', async () => {
    const { workspace } = store.get()
    const id = lane(workspace, activeSprint(workspace)!.id, 'todo')[0]!.id
    store.commit('a', (w, c) => ops.placeTicket(w, id, 'in_progress', undefined, c))
    store.commit('b', (w, c) => ops.placeTicket(w, id, 'completed', undefined, c))
    store.undo()
    expect(store.get().workspace.tickets.find((t) => t.id === id)?.status).toBe('in_progress')
    expect(store.get().undo).toBeNull()
    store.commit('c', (w, c) => ops.deleteTicket(w, id, c))
    store.commit('d', (w, c) => ops.purgeTrash(w, id, c), { irreversible: true })
    expect(store.get().undo).toBeNull()
    add('n')
    await store.clearWorkspace()
    store.undo()
    expect(store.get().workspace.tickets).toEqual([])
  })
  it('treats the edits of one visit to a ticket as a single step', () => {
    const t = store.get().workspace.tickets[0]!
    const edit = (title: string, group: string) =>
      store.commit('Ticket edited', (w, c) => ops.editTicket(w, t.id, { title }, c), {
        quiet: true,
        group,
      })
    edit('One', 'v1')
    edit('One two', 'v1')
    store.announce('v1')
    expect(store.get().toast).toMatchObject({ message: 'Ticket edited', undo: true })
    store.undo()
    expect(store.get().workspace.tickets[0]!.title).toBe(t.title)
    edit('A', 'v2')
    edit('B', 'v3')
    store.undo()
    expect(store.get().workspace.tickets[0]!.title).toBe('A')
  })
})

describe('rules', () => {
  it('turns violations into a message and no change', () => {
    const before = store.get().workspace
    const s2 = before.sprints[1]!.id
    expect(store.commit('x', (w, c) => ops.startSprint(w, s2, c))).toBe(false)
    expect(store.get().toast?.message).toContain('Close Sprint 01')
    expect(store.get().workspace).toBe(before)
  })
})

describe('failed saves', () => {
  it('keeps the work, warns, and recovers by retrying or with the next change', async () => {
    const { storage, store: s } = await browser.visit()
    const save = storage.saveWorkspace
    const fail = () => {
      storage.saveWorkspace = () => Promise.reject(new StorageError('quota', 'Full.'))
    }
    fail()
    add('one', s)
    await settled(s)
    expect(s.get().save).toMatchObject({ phase: 'failed', message: 'Full.' })
    expect(has('one', s)).toBe(true)
    expect(s.hasUnsavedChanges()).toBe(true)
    storage.saveWorkspace = save
    s.retrySave()
    await settled(s)
    expect(s.get().save).toMatchObject({ phase: 'saved', message: null })
    expect(await browser.saved()).toEqual(s.get().workspace)

    fail()
    add('two', s)
    await settled(s)
    storage.saveWorkspace = save
    add('three', s)
    await settled(s)
    expect((await browser.saved()).tickets.map((t) => t.title).slice(-2)).toEqual(['two', 'three'])
  })
  it('leaves everything in place when a replacement cannot be stored', async () => {
    const { storage, store: s } = await browser.visit()
    const before = s.get().workspace
    storage.saveWorkspace = () => Promise.reject(new StorageError('quota', 'Full.'))
    expect(await s.clearWorkspace()).toBe(false)
    expect(s.get().workspace).toBe(before)
    expect(s.get().toast?.message).toContain('unchanged')
    expect(await browser.saved()).toEqual(before)
  })
})

describe('two tabs', () => {
  const second = async () => (await browser.visit()).store

  it('picks up the other tab’s save when nothing is pending here', async () => {
    const other = await second()
    add('theirs', other)
    await settled(other)
    await store.checkForNewer()
    expect(has('theirs')).toBe(true)
    add('mine')
    await settled(store)
    expect(store.get().save.phase).toBe('saved')
  })
  it('never overwrites a save it has not seen', async () => {
    const other = await second()
    add('theirs', other)
    await settled(other)
    add('mine')
    await settled(store)
    expect(store.get().save.phase).toBe('conflict')
    add('mine too')
    await settled(store)
    expect((await browser.saved()).tickets.at(-1)!.title).toBe('theirs')
    expect(has('mine')).toBe(true)
    store.keepThisTab()
    await settled(store)
    expect((await browser.saved()).tickets.at(-1)!.title).toBe('mine too')
  })
  it('can take the other version instead', async () => {
    const other = await second()
    add('theirs', other)
    await settled(other)
    add('mine')
    await settled(store)
    await store.useOtherTab()
    expect([has('theirs'), has('mine')]).toEqual([true, false])
    expect(store.get().save.phase).toBe('saved')
    expect(store.hasUnsavedChanges()).toBe(false)
  })
  it('does not import over an unseen save', async () => {
    const other = await second()
    add('theirs', other)
    await settled(other)
    expect(await store.clearWorkspace()).toBe(false)
    expect(has('theirs')).toBe(true)
    expect(await store.clearWorkspace()).toBe(true)
  })
})
