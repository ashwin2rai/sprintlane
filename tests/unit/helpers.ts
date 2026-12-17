import type { Ctx } from '../../src/domain/types'
import type { LocalRecord, LocalStore, ReadResult } from '../../src/storage/local'

/** Deterministic clock (one second per read) and IDs. */
export const testCtx = (): Ctx => {
  let time = Date.parse('2026-01-05T09:00:00.000Z')
  let id = 0
  return {
    now: () => new Date((time += 1000)).toISOString(),
    newId: (prefix) => `${prefix}-${String(++id).padStart(4, '0')}`,
  }
}

export class MemoryStore implements LocalStore {
  writes = 0
  broken = false
  constructor(public result: ReadResult = { kind: 'empty' }) {}
  read() {
    return this.result
  }
  write(record: LocalRecord) {
    if (this.broken) return false
    this.writes++
    this.result = { kind: 'ok', record: structuredClone(record) }
    return true
  }
}
