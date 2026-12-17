import { describe, expect, it } from 'vitest'
import * as ops from '../../src/domain/operations'
import { activeSprint, lane } from '../../src/domain/selectors'
import { AppStore } from '../../src/state/store'
import { browserStore } from '../../src/storage/local'
import { MemoryStore, testCtx } from './helpers'

const open = (local = new MemoryStore()) => ({ local, store: new AppStore(local, testCtx()) })
const content = (s: AppStore) => ({ ...s.get().workspace, updatedAt: '' })

describe('seeding', () => {
  it('seeds a new browser once and keeps an emptied workspace empty', () => {
    const { local, store } = open()
    expect(store.get().workspace.tickets).toHaveLength(14)
    store.startFresh()
    const again = new AppStore(local, testCtx())
    expect(again.get().workspace.tickets).toEqual([])
    expect(again.get().sampleBanner).toBe(false)
  })
  it.each(['not json', '{"workspace":{"schemaVersion":99}}'])(
    'never seeds or writes over unreadable data: %s',
    (raw) => {
      const data = new Map([['sprintlane:workspace', raw]])
      const storage = {
        getItem: (k: string) => data.get(k) ?? null,
        setItem: (k: string, v: string) => void data.set(k, v),
      } as Storage
      const store = new AppStore(
        browserStore(() => storage),
        testCtx(),
      )
      expect(store.get().unreadable?.raw).toBe(raw)
      expect(store.get().workspace.tickets).toEqual([])
      store.commit('x', (w, c) => ops.createTicket(w, { title: 'x', sprintId: null }, c))
      expect(data.get('sprintlane:workspace')).toBe(raw)
    },
  )
  it('reports blocked storage instead of seeding', () => {
    const local = browserStore(() => {
      throw new Error('SecurityError')
    })
    expect(new AppStore(local, testCtx()).get().unreadable).toMatchObject({ raw: null })
  })
})

describe('undo', () => {
  it('reverses a whole sprint closure at once', () => {
    const { store, local } = open()
    const before = content(store)
    const [s1, s2] = store.get().workspace.sprints
    store.commit('closed', (w, c) => ops.closeSprint(w, s1!.id, s2!.id, c))
    expect(activeSprint(store.get().workspace)).toBeUndefined()
    store.undo()
    expect(content(store)).toEqual(before)
    expect(local.result).toMatchObject({ record: { workspace: { sprints: before.sprints } } })
  })
  it('covers only the latest change and not a replacement or purge', () => {
    const { store } = open()
    const id = lane(store.get().workspace, activeSprint(store.get().workspace)!.id, 'todo')[0]!.id
    store.commit('a', (w, c) => ops.placeTicket(w, id, 'in_progress', undefined, c))
    store.commit('b', (w, c) => ops.placeTicket(w, id, 'completed', undefined, c))
    store.undo()
    expect(store.get().workspace.tickets.find((t) => t.id === id)?.status).toBe('in_progress')
    expect(store.get().undo).toBeNull()
    store.commit('c', (w, c) => ops.deleteTicket(w, id, c))
    store.commit('d', (w, c) => ops.purgeTrash(w, id, c), { irreversible: true })
    expect(store.get().undo).toBeNull()
    store.commit('e', (w, c) => ops.createTicket(w, { title: 'n', sprintId: null }, c))
    store.startFresh()
    store.undo()
    expect(store.get().workspace.tickets).toEqual([])
  })
})

describe('persistence', () => {
  it('flags a refused write and recovers on the next success', () => {
    const { store, local } = open()
    const add = () =>
      store.commit('x', (w, c) => ops.createTicket(w, { title: 'x', sprintId: null }, c))
    local.broken = true
    add()
    expect(store.get().storageFailed).toBe(true)
    expect(store.get().workspace.tickets).toHaveLength(15)
    local.broken = false
    add()
    expect(store.get().storageFailed).toBe(false)
  })
  it('turns rule violations into a message and no change', () => {
    const { store, local } = open()
    const writes = local.writes
    const s2 = store.get().workspace.sprints[1]!.id
    expect(store.commit('x', (w, c) => ops.startSprint(w, s2, c))).toBe(false)
    expect(store.get().toast?.message).toContain('Close Sprint 01')
    expect(local.writes).toBe(writes)
  })
})
