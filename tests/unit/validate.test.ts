import { beforeEach, describe, expect, it } from 'vitest'
import { demoWorkspace } from '../../src/data/demo'
import * as ops from '../../src/domain/operations'
import type { Workspace } from '../../src/domain/types'
import { parseWorkspace, serializeWorkspace } from '../../src/domain/validate'
import { testCtx } from './helpers'

type Loose = Record<string, never> & {
  schemaVersion: unknown
  sprints: Record<string, unknown>[]
  tickets: Record<string, unknown>[]
}

let ws: Workspace
beforeEach(() => {
  ws = demoWorkspace(testCtx())
})

const broken = (change: (w: Loose) => void) => {
  const copy = structuredClone(ws) as unknown as Loose
  change(copy)
  return () => parseWorkspace(JSON.stringify(copy))
}

describe('file contract', () => {
  it('round-trips archive, trash, ordering and checklists', () => {
    const ctx = testCtx()
    const [s1, s2] = ws.sprints
    let w = ops.deleteTicket(ws, ws.tickets[2]!.id, ctx)
    w = ops.placeTicket(w, ws.tickets[3]!.id, 'todo', 0, ctx)
    w = ops.toggleTask(w, ws.tickets[4]!.id, 2, ctx)
    w = ops.closeSprint(w, s1!.id, s2!.id, ctx)
    expect(parseWorkspace(serializeWorkspace(w))).toEqual(w)
  })
  it.each<[string, RegExp, (w: Loose) => void]>([
    ['unknown version', /schema version 2/, (w) => (w.schemaVersion = 2)],
    ['missing version', /no schema version/, (w) => delete (w as Partial<Loose>).schemaVersion],
    ['duplicate ticket', /share the ID/, (w) => (w.tickets[1]!.id = w.tickets[0]!.id)],
    ['duplicate sprint', /share the ID/, (w) => (w.sprints[1]!.id = w.sprints[0]!.id)],
    ['blank title', /title is blank/, (w) => (w.tickets[0]!.title = '  ')],
    ['dangling sprint', /not in the file/, (w) => (w.tickets[0]!.sprintId = 'gone')],
    [
      'two active sprints',
      /More than one sprint is active/,
      (w) => Object.assign(w.sprints[1]!, { state: 'active', startedAt: ws.updatedAt }),
    ],
    ['bad status', /status should be one of/, (w) => (w.tickets[0]!.status = 'blocked')],
    ['bad date', /date like/, (w) => (w.sprints[0]!.plannedStart = '2026-02-30')],
    ['contradictory completion', /contradicts/, (w) => (w.tickets[0]!.completedAt = ws.updatedAt)],
  ])('rejects %s with an explanation', (_name, message, change) => {
    expect(broken(change)).toThrow(message)
  })
  it('rejects an ID shared between live work and trash', () => {
    const w = ops.deleteTicket(ws, ws.tickets[0]!.id, testCtx())
    w.trash[0]!.ticket.id = w.tickets[0]!.id
    expect(() => parseWorkspace(serializeWorkspace(w))).toThrow('share the ID')
  })
  it('rejects text that is not a workspace', () => {
    expect(() => parseWorkspace('{oops')).toThrow('not valid JSON')
    expect(() => parseWorkspace('[]')).toThrow('object')
  })
})
