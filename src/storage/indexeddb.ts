/** The workspace's home: one record in this browser's IndexedDB. */
import { validateWorkspace } from '../domain/validate'
import {
  StorageError,
  type LoadResult,
  type StorageStatus,
  type StoredRecord,
  type WorkspaceStorage,
} from './types'

export const DB_NAME = 'sprintlane'
export const DB_VERSION = 1
export const STORE = 'workspaces'
export const KEY = 'primary'
const OPEN_TIMEOUT_MS = 10_000

const describe = (e: unknown): StorageError => {
  if (e instanceof StorageError) return e
  const name = e instanceof DOMException || e instanceof Error ? e.name : ''
  return name === 'QuotaExceededError'
    ? new StorageError('quota', 'This browser has run out of storage space.')
    : new StorageError('failed', 'This browser could not save your latest changes.')
}

/**
 * Each version adds a step and none removes data, so any older database
 * upgrades in place. Add `if (from < 2) …` for the next version.
 */
export const upgrade = (db: IDBDatabase, from: number) => {
  if (from < 1 && !db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE)
}

const openOnce = (factory: IDBFactory, version?: number) =>
  new Promise<IDBDatabase>((resolve, reject) => {
    let settled = false
    const fail = (e: unknown) => {
      settled = true
      clearTimeout(timer)
      reject(e as Error)
    }
    // Some browsers can leave an open request hanging with no event at all.
    const timer = setTimeout(
      () =>
        fail(
          new StorageError(
            'unavailable',
            'Browser storage did not respond. Close other Sprintlane tabs and try again.',
          ),
        ),
      OPEN_TIMEOUT_MS,
    )
    const request = factory.open(DB_NAME, version)
    request.onupgradeneeded = (e) => upgrade(request.result, e.oldVersion)
    request.onsuccess = () => {
      if (settled) return request.result.close()
      settled = true
      clearTimeout(timer)
      resolve(request.result)
    }
    request.onerror = () => fail(request.error)
  })

interface Environment {
  factory(): IDBFactory
  manager?: Pick<StorageManager, 'persist' | 'persisted'>
  channel?: BroadcastChannel
  now?: () => string
}

export const indexedDbStorage = ({
  factory,
  manager,
  channel,
  now = () => new Date().toISOString(),
}: Environment): WorkspaceStorage => {
  const writer = Math.random().toString(36).slice(2)
  let db: IDBDatabase | null = null

  const drop = () => {
    db?.close()
    db = null
  }

  const open = async (): Promise<IDBDatabase> => {
    let opened: IDBDatabase
    try {
      const idb = factory()
      opened = await openOnce(idb, DB_VERSION).catch((e: unknown) => {
        // A newer release has upgraded the database. Use it as it is; the
        // workspace's own schema version decides whether we can read it.
        if ((e as DOMException | null)?.name === 'VersionError') return openOnce(idb)
        throw e
      })
    } catch (e) {
      throw e instanceof StorageError
        ? e
        : new StorageError('unavailable', 'This browser is blocking local storage for this site.')
    }
    opened.onclose = () => {
      if (db === opened) db = null
    }
    // Never hold up another tab that is upgrading to a newer release.
    opened.onversionchange = () => {
      opened.close()
      if (db === opened) db = null
    }
    db = opened
    return opened
  }

  /** Mobile browsers drop idle connections, so one failure earns one fresh attempt. */
  const withDb = async <T>(task: (db: IDBDatabase) => Promise<T>): Promise<T> => {
    const reused = db !== null
    try {
      // No await when already open: the write must be queued before this call
      // returns, so that it survives the page closing right afterwards.
      return await task(db ?? (await open()))
    } catch (e) {
      const error = describe(e)
      if (!reused || error.kind !== 'failed') throw error
      drop()
      try {
        return await task(await open())
      } catch (again) {
        throw describe(again)
      }
    }
  }

  const status = async (ask: boolean): Promise<StorageStatus> => {
    try {
      if (!manager?.persisted) return { persistent: null }
      if (await manager.persisted()) return { persistent: true }
      return { persistent: ask && manager.persist ? await manager.persist() : false }
    } catch {
      return { persistent: null }
    }
  }

  return {
    writer,

    initializeDatabase: () => withDb(async () => undefined),

    loadWorkspace: () =>
      withDb(
        (d) =>
          new Promise<LoadResult>((resolve, reject) => {
            const tx = d.transaction(STORE, 'readonly')
            const request = tx.objectStore(STORE).get(KEY)
            tx.onerror = tx.onabort = () => reject(tx.error as DOMException)
            request.onsuccess = () => {
              if (request.result === undefined) resolve({ kind: 'empty' })
              else resolve(readRecord(request.result))
            }
          }),
      ).catch((e: unknown) => {
        const error = describe(e)
        throw error.kind === 'failed'
          ? new StorageError('unavailable', 'This browser could not read its saved data.')
          : error
      }),

    saveWorkspace: ({ workspace, sampleBanner }, expected) =>
      withDb(
        (d) =>
          new Promise<StoredRecord>((resolve, reject) => {
            const tx = d.transaction(STORE, 'readwrite', { durability: 'strict' })
            const store = tx.objectStore(STORE)
            let conflict = false
            let saved: StoredRecord | null = null
            tx.oncomplete = () => {
              if (!saved) return
              channel?.postMessage(saved.revision)
              resolve(saved)
            }
            tx.onabort = () =>
              reject(
                conflict
                  ? new StorageError('conflict', 'This workspace was changed in another tab.')
                  : (tx.error as DOMException),
              )
            const write = (revision: number) => {
              const record = { workspace, sampleBanner, revision, savedAt: now(), writer }
              store.put(record, KEY)
              saved = record
            }
            const current = store.get(KEY)
            if (expected === 'any') {
              current.onsuccess = () => write(revisionOf(current.result) + 1)
              return
            }
            // The check and the write are queued together, and a failed check rolls
            // the whole transaction back. A cleared database is not a conflict.
            current.onsuccess = () => {
              if (current.result !== undefined && revisionOf(current.result) !== expected) {
                conflict = true
                tx.abort()
              }
            }
            write(expected + 1)
          }),
      ),

    getStorageStatus: () => status(false),
    requestPersistence: () => status(true),

    onExternalSave(listener) {
      if (!channel) return () => undefined
      const handler = (e: MessageEvent) => {
        if (typeof e.data === 'number') listener(e.data)
      }
      channel.addEventListener('message', handler)
      return () => channel.removeEventListener('message', handler)
    },
  }
}

const revisionOf = (value: unknown): number => {
  const revision = (value as Partial<StoredRecord> | null | undefined)?.revision
  return typeof revision === 'number' ? revision : 0
}

const readRecord = (value: unknown): LoadResult => {
  const record = value as Partial<StoredRecord> | null
  try {
    return {
      kind: 'ok',
      record: {
        workspace: validateWorkspace(record?.workspace),
        sampleBanner: record?.sampleBanner === true,
        revision: revisionOf(record),
        savedAt: typeof record?.savedAt === 'string' ? record.savedAt : '',
        writer: String(record?.writer),
      },
    }
  } catch (e) {
    return {
      kind: 'corrupt',
      reason: e instanceof Error ? e.message : String(e),
      raw: JSON.stringify(record?.workspace ?? record, null, 2),
    }
  }
}
