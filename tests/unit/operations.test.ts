import { beforeEach, describe, expect, it } from 'vitest'
import { demoWorkspace } from '../../src/data/demo'
import * as ops from '../../src/domain/operations'
import {
  activeSprint,
  lane,
  listTickets,
  moveDestinations,
  nextSprintName,
  plannedSprints,
  progress,
  search,
} from '../../src/domain/selectors'
import type { Ctx, Ticket, Workspace } from '../../src/domain/types'
import { validateWorkspace } from '../../src/domain/validate'
import { testCtx } from './helpers'

let ctx: Ctx
let ws: Workspace
let s1: string
let s2: string
const byTitle = (w: Workspace, title: string): Ticket => {
  const t = w.tickets.find((x) => x.title === title)
  if (!t) throw new Error(`no ticket ${title}`)
  return t
}
const titles = (tickets: Ticket[]) => tickets.map((t) => t.title)

beforeEach(() => {
  ctx = testCtx()
  ws = demoWorkspace(ctx)
  s1 = activeSprint(ws)!.id
  s2 = plannedSprints(ws)[0]!.id
})

describe('demo', () => {
  it('matches the specified sample and is a valid workspace', () => {
    expect(titles(lane(ws, s1, 'todo'))).toEqual([
      'Prepare weekly presentation',
      'Update documentation',
      'Review budget proposal',
      'Organize project files',
    ])
    expect(titles(lane(ws, s1, 'in_progress'))).toEqual([
      'Review project requirements',
      'Investigate performance issue',
    ])
    expect(titles(lane(ws, s1, 'completed'))).toEqual([
      'Set up development environment',
      'Schedule kickoff meeting',
    ])
    expect(listTickets(ws, s2)).toHaveLength(3)
    expect(listTickets(ws, null)).toHaveLength(3)
    expect(progress(ws, s1)).toEqual({ completed: 2, total: 8 })
    expect(validateWorkspace(ws)).toEqual(ws)
  })
})

describe('capture', () => {
  it('appends trimmed To Do tickets to the end of the chosen list', () => {
    let next = ops.createTicket(ws, { title: '  One ', sprintId: s1 }, ctx)
    next = ops.createTicket(next, { title: 'Two', sprintId: s1 }, ctx)
    next = ops.createTicket(next, { title: 'Later', sprintId: null }, ctx)
    expect(titles(lane(next, s1, 'todo')).slice(-2)).toEqual(['One', 'Two'])
    expect(titles(listTickets(next, null)).at(-1)).toBe('Later')
    expect(byTitle(next, 'One')).toMatchObject({ status: 'todo', description: '' })
  })
  it('rejects blank titles and closed sprints', () => {
    expect(() => ops.createTicket(ws, { title: ' \n ', sprintId: null }, ctx)).toThrow('title')
    const closed = ops.closeSprint(ws, s1, null, ctx)
    expect(() => ops.createTicket(closed, { title: 'x', sprintId: s1 }, ctx)).toThrow('closed')
  })
  it('never reuses an ID held by live or trashed work', () => {
    const taken = [ws.tickets[0]!.id, ws.tickets[1]!.id]
    const trashed = ops.deleteTicket(ws, taken[1]!, ctx)
    const ids = [...taken, 'SL-NEW']
    const next = ops.createTicket(
      trashed,
      { title: 'x', sprintId: null },
      { ...ctx, newId: () => ids.shift()! },
    )
    expect(byTitle(next, 'x').id).toBe('SL-NEW')
  })
})

describe('board', () => {
  it('quick moves append to open lanes and put completions first', () => {
    const id = byTitle(ws, 'Update documentation').id
    const started = ops.placeTicket(ws, id, 'in_progress', undefined, ctx)
    expect(titles(lane(started, s1, 'in_progress')).at(-1)).toBe('Update documentation')
    const done = ops.placeTicket(started, id, 'completed', undefined, ctx)
    expect(titles(lane(done, s1, 'completed'))[0]).toBe('Update documentation')
    expect(progress(done, s1).completed).toBe(3)
    const back = ops.placeTicket(done, id, 'in_progress', undefined, ctx)
    expect(byTitle(back, 'Update documentation').completedAt).toBeNull()
    expect(titles(lane(back, s1, 'in_progress')).at(-1)).toBe('Update documentation')
  })
  it('inserts at an exact position, within and across lanes', () => {
    const id = byTitle(ws, 'Organize project files').id
    expect(titles(lane(ops.placeTicket(ws, id, 'todo', 1, ctx), s1, 'todo'))).toEqual([
      'Prepare weekly presentation',
      'Organize project files',
      'Update documentation',
      'Review budget proposal',
    ])
    const across = ops.placeTicket(ws, id, 'in_progress', 1, ctx)
    expect(titles(lane(across, s1, 'in_progress'))).toEqual([
      'Review project requirements',
      'Organize project files',
      'Investigate performance issue',
    ])
  })
  it('treats a drop in place as no change', () => {
    const id = byTitle(ws, 'Update documentation').id
    expect(ops.placeTicket(ws, id, 'todo', 1, ctx)).toBe(ws)
  })
  it('keeps Planning order independent of board priority', () => {
    const before = titles(listTickets(ws, s1))
    const id = byTitle(ws, 'Organize project files').id
    expect(titles(listTickets(ops.placeTicket(ws, id, 'todo', 0, ctx), s1))).toEqual(before)
  })
  it('blocks statuses that a list cannot hold', () => {
    const planned = listTickets(ws, s2)[0]!.id
    expect(() => ops.placeTicket(ws, planned, 'completed', undefined, ctx)).toThrow()
    const backlog = listTickets(ws, null)[0]!.id
    expect(() => ops.placeTicket(ws, backlog, 'in_progress', undefined, ctx)).toThrow()
  })
})

describe('moving between lists', () => {
  it('keeps identity and content, preserves status, resets in Backlog', () => {
    const t = byTitle(ws, 'Review project requirements')
    const planned = byTitle(ops.moveTicket(ws, t.id, s2, ctx), t.title)
    expect(planned).toMatchObject({
      id: t.id,
      description: t.description,
      sprintId: s2,
      status: 'in_progress',
    })
    const backlog = byTitle(ops.moveTicket(ws, t.id, null, ctx), t.title)
    expect(backlog).toMatchObject({ sprintId: null, status: 'todo' })
  })
  it('returns completed work to an open status first', () => {
    const t = byTitle(ws, 'Schedule kickoff meeting')
    expect(byTitle(ops.moveTicket(ws, t.id, s2, ctx), t.title)).toMatchObject({
      status: 'in_progress',
      completedAt: null,
    })
  })
  it('offers neither closed sprints nor the current list', () => {
    const closed = ops.closeSprint(ws, s1, null, ctx)
    const names = moveDestinations(closed, listTickets(closed, s2)[0]!).map((d) => d.name)
    expect(names).toEqual(['Backlog'])
  })
})

describe('sprint lifecycle', () => {
  it('allows only one active sprint', () => {
    expect(() => ops.startSprint(ws, s2, ctx)).toThrow('Close Sprint 01')
  })
  it('closes the sample into Sprint 02 as 2 archived, 6 transferred, 9 planned', () => {
    const closed = ops.closeSprint(ws, s1, s2, ctx)
    expect(listTickets(closed, s1)).toHaveLength(2)
    expect(listTickets(closed, s2)).toHaveLength(9)
    expect(activeSprint(closed)).toBeUndefined()
    expect(closed.sprints[0]).toMatchObject({
      state: 'closed',
      closingSummary: { completed: 2, total: 8, rolledOver: 6 },
    })
    expect(titles(listTickets(closed, s2)).slice(0, 4)).toEqual([
      'Prepare project roadmap',
      'Review stakeholder feedback',
      'Explore automation opportunities',
      'Prepare weekly presentation',
    ])
    expect(byTitle(closed, 'Investigate performance issue').status).toBe('in_progress')
    expect(validateWorkspace(closed)).toEqual(closed)
    const started = ops.startSprint(closed, s2, ctx)
    expect(lane(started, s2, 'in_progress')).toHaveLength(2)
    expect(progress(started, s2)).toEqual({ completed: 0, total: 9 })
  })
  it('resets everything to To Do when rolling into Backlog', () => {
    const closed = ops.closeSprint(ws, s1, null, ctx)
    expect(listTickets(closed, null)).toHaveLength(9)
    expect(listTickets(closed, null).every((t) => t.status === 'todo')).toBe(true)
  })
  it('requires an explicit, valid destination and changes nothing otherwise', () => {
    const before = structuredClone(ws)
    expect(() => ops.closeSprint(ws, s1, undefined, ctx)).toThrow('Choose')
    expect(() => ops.closeSprint(ws, s1, s1, ctx)).toThrow()
    expect(() => ops.closeSprint(ws, s1, 'nope', ctx)).toThrow()
    expect(ws).toEqual(before)
  })
  it('closes without a destination when nothing is unfinished', () => {
    let w = ws
    for (const t of listTickets(ws, s1)) {
      if (t.status !== 'completed') w = ops.placeTicket(w, t.id, 'completed', undefined, ctx)
    }
    const closed = ops.closeSprint(w, s1, undefined, ctx)
    expect(closed.sprints[0]!.closingSummary).toEqual({ completed: 8, total: 8, rolledOver: 0 })
  })
  it('starts with Planning order as priority in each lane', () => {
    let w = ops.closeSprint(ws, s1, s2, ctx)
    const first = listTickets(w, s2)[0]!
    w = ops.placeTicket(w, first.id, 'in_progress', undefined, ctx)
    w = ops.startSprint(w, s2, ctx)
    expect(titles(lane(w, s2, 'in_progress'))[0]).toBe(first.title)
  })
  it('validates names and dates, and deletes only empty planned sprints', () => {
    const input = { name: 'S', plannedStart: '2026-02-02', plannedEnd: '2026-02-01' }
    expect(() => ops.createSprint(ws, input, ctx)).toThrow('end date')
    expect(() => ops.createSprint(ws, { ...input, name: ' ' }, ctx)).toThrow('name')
    expect(() => ops.deleteSprint(ws, s2, ctx)).toThrow('Move the tickets')
    expect(() => ops.deleteSprint(ws, s1, ctx)).toThrow('planned')
    const w = ops.createSprint(ws, { ...input, plannedStart: null }, ctx)
    expect(nextSprintName(ws)).toBe('Sprint 03')
    expect(ops.deleteSprint(w, w.sprints[2]!.id, ctx).sprints).toEqual(ws.sprints)
  })
})

describe('archive and trash', () => {
  it('reopens the same ticket to Backlog without rewriting history', () => {
    const closed = ops.closeSprint(ws, s1, s2, ctx)
    const t = byTitle(closed, 'Set up development environment')
    const w = ops.reopenTicket(ops.editTicket(closed, t.id, { title: 'New' }, ctx), t.id, ctx)
    expect(w.tickets.find((x) => x.id === t.id)).toMatchObject({
      sprintId: null,
      status: 'todo',
      completedAt: null,
      title: 'New',
    })
    const after = ops.deleteTicket(w, byTitle(w, 'Schedule kickoff meeting').id, ctx)
    expect(after.sprints[0]).toEqual(closed.sprints[0])
    expect(() => ops.placeTicket(closed, t.id, 'in_progress', undefined, ctx)).toThrow()
    expect(() => ops.moveTicket(closed, t.id, s2, ctx)).toThrow()
    expect(() => ops.reopenTicket(ws, ws.tickets[0]!.id, ctx)).toThrow()
  })
  it('restores to the prior place with the same identity', () => {
    const t = byTitle(ws, 'Update documentation')
    const gone = ops.deleteTicket(ws, t.id, ctx)
    expect(gone.trash[0]!.ticket).toEqual(t)
    const back = ops.restoreTicket(gone, t.id, ctx)
    expect(titles(lane(back, s1, 'todo'))).toEqual(titles(lane(ws, s1, 'todo')))
    expect(back.trash).toEqual([])
  })
  it('restores to Backlog when the prior sprint is closed or gone', () => {
    const t = byTitle(ws, 'Review project requirements')
    const closed = ops.closeSprint(ops.deleteTicket(ws, t.id, ctx), s1, null, ctx)
    const back = ops.restoreTicket(closed, t.id, ctx)
    expect(byTitle(back, t.title)).toMatchObject({ id: t.id, sprintId: null, status: 'todo' })
    expect(validateWorkspace(back)).toEqual(back)
  })
  it('returns trashed completed work to its archive', () => {
    const t = byTitle(ws, 'Schedule kickoff meeting')
    const closed = ops.closeSprint(ops.deleteTicket(ws, t.id, ctx), s1, null, ctx)
    expect(byTitle(ops.restoreTicket(closed, t.id, ctx), t.title).sprintId).toBe(s1)
  })
  it('purges permanently', () => {
    const gone = ops.deleteTicket(ws, ws.tickets[0]!.id, ctx)
    expect(ops.purgeTrash(gone, ws.tickets[0]!.id, ctx).trash).toEqual([])
    expect(ops.purgeTrash(gone, 'all', ctx).tickets).toHaveLength(13)
  })
})

describe('search', () => {
  it('matches titles, Markdown, IDs and sprint names in every location', () => {
    const closed = ops.closeSprint(ws, s1, s2, ctx)
    expect(search(closed, 'kickoff')[0]).toMatchObject({ kind: 'Archived', name: 'Sprint 01' })
    expect(search(ws, 'SIGN-OFF stakeholders')[0]!.tickets[0]!.title).toBe(
      'Review project requirements',
    )
    expect(search(ws, ws.tickets[3]!.id.toLowerCase())[0]!.tickets).toHaveLength(1)
    expect(search(ws, 'sprint 02')[0]!.tickets).toHaveLength(3)
    expect(search(ws, 'review').map((g) => g.kind)).toEqual(['Active', 'Planned', 'Backlog'])
    expect(search(ws, '  ')).toEqual([])
  })
  it('leaves trashed work out', () => {
    const t = byTitle(ws, 'Review budget proposal')
    expect(search(ops.deleteTicket(ws, t.id, ctx), 'budget')).toEqual([])
  })
})
