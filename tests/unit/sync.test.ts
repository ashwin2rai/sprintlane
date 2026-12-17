/** Drive rules against an in-memory double. No Google service is involved. */
import { beforeEach, describe, expect, it } from 'vitest'
import * as ops from '../../src/domain/operations'
import { serializeWorkspace } from '../../src/domain/validate'
import { DriveError, type DriveGateway, type RemoteFile } from '../../src/drive/gateway'
import { DriveSync } from '../../src/drive/sync'
import { AppStore } from '../../src/state/store'
import { MemoryStore, testCtx } from './helpers'

class FakeDrive implements DriveGateway {
  configured = true
  files = new Map<string, { name: string; text: string; rev: number }>()
  updates = 0
  fail: Partial<Record<'authorize' | 'stat' | 'read' | 'create' | 'update', DriveError>> = {}
  /** Runs while an upload is in flight. */
  during: (() => void) | null = null
  /** The server stores the upload, but the reply never arrives. */
  loseReply = false
  picked: string | null = null
  preload = async () => {}
  hasSession = () => !this.fail.authorize
  endSession() {}
  private check(step: keyof FakeDrive['fail']) {
    const e = this.fail[step]
    if (e) throw e
  }
  async authorize() {
    this.check('authorize')
  }
  async pick() {
    return this.picked ? { id: this.picked, name: 'picked' } : null
  }
  private meta(id: string): RemoteFile {
    const f = this.files.get(id)
    if (!f) throw new DriveError('missing', 'gone')
    return { id, name: f.name, revision: `r${f.rev}`, canEdit: true }
  }
  async stat(id: string) {
    this.check('stat')
    return this.meta(id)
  }
  async read(id: string) {
    this.check('read')
    return this.files.get(id)!.text
  }
  async create(name: string, text: string) {
    this.check('create')
    const id = `f${this.files.size + 1}`
    this.files.set(id, { name, text, rev: 1 })
    return this.meta(id)
  }
  async update(id: string, text: string) {
    this.during?.()
    this.check('update')
    const f = this.files.get(id)!
    this.updates++
    Object.assign(f, { text, rev: f.rev + 1 })
    if (this.loseReply) throw new DriveError('network', 'lost')
    return this.meta(id)
  }
}

let drive: FakeDrive
let store: AppStore
let sync: DriveSync
const add = (title: string) =>
  store.commit('add', (w, c) => ops.createTicket(w, { title, sprintId: null }, c))
const has = (title: string) => store.get().workspace.tickets.some((t) => t.title === title)
const remoteEdit = (text: string) => {
  const f = drive.files.get('f1')!
  Object.assign(f, { text, rev: f.rev + 1 })
}

beforeEach(async () => {
  drive = new FakeDrive()
  store = new AppStore(new MemoryStore(), testCtx())
  sync = new DriveSync(store, drive)
  await sync.createFile('w.json')
})

describe('saving', () => {
  it('creates, binds and uploads the exact workspace', async () => {
    expect(store.get()).toMatchObject({ dirty: false, drive: { fileId: 'f1', revision: 'r1' } })
    add('local')
    expect(store.get().dirty).toBe(true)
    expect(await sync.sync()).toBe('saved')
    expect(store.get().dirty).toBe(false)
    expect(drive.files.get('f1')!.text).toBe(serializeWorkspace(store.get().workspace))
  })
  it('keeps an edit made during upload pending', async () => {
    add('one')
    drive.during = () => add('two')
    expect(await sync.sync()).toBe('saved')
    expect(store.get().dirty).toBe(true)
    expect(drive.files.get('f1')!.text).not.toContain('"two"')
    drive.during = null
    await sync.sync()
    expect(store.get().dirty).toBe(false)
    expect(drive.files.get('f1')!.text).toContain('"two"')
  })
  it.each([
    ['network', 'error'],
    ['readonly', 'error'],
    ['auth', 'auth'],
    ['missing', 'missing'],
  ] as const)('keeps work pending after a %s failure', async (kind, problem) => {
    add('local')
    drive.fail.update = new DriveError(kind, 'nope')
    expect(await sync.sync()).toBeNull()
    expect(store.get()).toMatchObject({ dirty: true, sync: { problem, phase: 'idle' } })
    expect(has('local')).toBe(true)
    drive.fail = {}
    expect(await sync.sync()).toBe('saved')
    expect(store.get().sync.problem).toBeNull()
  })
  it('never recreates a missing file', async () => {
    add('local')
    drive.files.clear()
    await sync.sync()
    expect(store.get().sync.problem).toBe('missing')
    expect(drive.files.size).toBe(0)
  })
  it('recognises its own upload when the reply was lost', async () => {
    add('local')
    drive.loseReply = true
    await sync.sync()
    expect(store.get().sync.problem).toBe('error')
    drive.loseReply = false
    expect(await sync.sync()).toBe('saved')
  })
  it('does not rebind a workspace replaced during upload', async () => {
    add('local')
    drive.during = () => store.startFresh()
    expect(await sync.sync()).toBeNull()
    expect(store.get()).toMatchObject({ drive: null, workspace: { tickets: [] } })
  })
})

describe('conflicts and refresh', () => {
  const other = () =>
    serializeWorkspace(
      ops.createTicket(
        store.get().workspace,
        { title: 'remote', sprintId: null },
        { now: () => '2027-01-01T00:00:00.000Z', newId: () => 'SL-REMOTE' },
      ),
    )

  it('pauses without writing when both sides changed', async () => {
    remoteEdit(other())
    add('local')
    await sync.sync()
    expect(store.get().sync.problem).toBe('conflict')
    expect(drive.updates).toBe(0)
    expect(has('local')).toBe(true)
    expect(await sync.createFile('copy.json')).toBe(true)
    expect(store.get()).toMatchObject({ dirty: false, drive: { fileId: 'f2' } })
    expect(drive.files.get('f1')!.text).toContain('remote')
  })
  it('loads a newer remote version only without local changes', async () => {
    remoteEdit(other())
    expect(await sync.sync()).toBe('refreshed')
    expect(has('remote')).toBe(true)
    expect(store.get().drive?.revision).toBe('r2')
    expect(await sync.sync()).toBe('current')
  })
  it('keeps local work when the remote file is invalid', async () => {
    const before = store.get().workspace
    remoteEdit('{bad')
    expect(await sync.sync()).toBeNull()
    expect(store.get().workspace).toBe(before)
    expect(store.get().sync.message).toContain('not valid JSON')
  })
  it('keeps local work when authorization is unavailable', async () => {
    const before = store.get().workspace
    drive.fail.authorize = new DriveError('auth', 'no')
    await sync.sync()
    expect(store.get()).toMatchObject({ workspace: before, sync: { problem: 'auth' } })
  })
})

describe('choosing an existing file', () => {
  it('returns a validated file without replacing or uploading', async () => {
    drive.picked = 'f1'
    const before = store.get().workspace
    const file = await sync.chooseFile()
    expect(file?.binding.fileId).toBe('f1')
    expect(store.get().workspace).toBe(before)
    expect(drive.updates).toBe(0)
  })
  it('explains an invalid choice', async () => {
    drive.picked = 'f1'
    remoteEdit('{"schemaVersion":7}')
    expect(await sync.chooseFile()).toBeNull()
    expect(store.get().sync.message).toContain('schema version 7')
  })
})
