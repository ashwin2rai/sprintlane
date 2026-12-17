/**
 * Every change to a workspace. Each operation takes a workspace and returns a
 * new one, or throws DomainError and leaves the input untouched. A caller can
 * therefore treat any operation, including sprint closure, as atomic and undo
 * it by putting the previous workspace back.
 */
import { toggleChecklistItem } from './checklist'
import { activeSprint, findSprint, findTicket, lane, listTickets } from './selectors'
import {
  DomainError,
  SCHEMA_VERSION,
  type Ctx,
  type Sprint,
  type Status,
  type Ticket,
  type Workspace,
} from './types'

export const emptyWorkspace = (ctx: Ctx): Workspace => ({
  schemaVersion: SCHEMA_VERSION,
  workspaceId: ctx.newId('WS'),
  updatedAt: ctx.now(),
  sprints: [],
  tickets: [],
  trash: [],
})

// ---- helpers ---------------------------------------------------------------

const needTicket = (ws: Workspace, id: string): Ticket => {
  const ticket = findTicket(ws, id)
  if (!ticket) throw new DomainError('That ticket no longer exists.')
  return ticket
}

const needSprint = (ws: Workspace, id: string): Sprint => {
  const sprint = findSprint(ws, id)
  if (!sprint) throw new DomainError('That sprint no longer exists.')
  return sprint
}

const needOpenList = (ws: Workspace, sprintId: string | null) => {
  if (sprintId !== null && needSprint(ws, sprintId).state === 'closed') {
    throw new DomainError('A closed sprint cannot receive tickets.')
  }
}

const isArchived = (ws: Workspace, ticket: Ticket) =>
  findSprint(ws, ticket.sprintId)?.state === 'closed'

const after = (values: number[]) => values.reduce((max, v) => Math.max(max, v), -1) + 1
const nextOrder = (ws: Workspace, sprintId: string | null, status: Status) =>
  after(lane(ws, sprintId, status).map((t) => t.order))
const nextListOrder = (ws: Workspace, sprintId: string | null) =>
  after(listTickets(ws, sprintId).map((t) => t.listOrder))

const putTickets = (ws: Workspace, changed: Ticket[], now: string): Workspace => {
  const byId = new Map(changed.map((t) => [t.id, t]))
  return { ...ws, updatedAt: now, tickets: ws.tickets.map((t) => byId.get(t.id) ?? t) }
}

const cleanTitle = (title: string): string => {
  const clean = title.replace(/\s*[\r\n]+\s*/g, ' ').trim()
  if (!clean) throw new DomainError('A ticket needs a title.')
  return clean
}

const uniqueId = (ws: Workspace, ctx: Ctx, prefix: string): string => {
  for (;;) {
    const id = ctx.newId(prefix)
    const taken =
      ws.tickets.some((t) => t.id === id) ||
      ws.trash.some((e) => e.ticket.id === id) ||
      ws.sprints.some((s) => s.id === id)
    if (!taken) return id
  }
}

// ---- tickets ---------------------------------------------------------------

export const createTicket = (
  ws: Workspace,
  input: { title: string; sprintId: string | null },
  ctx: Ctx,
): Workspace => {
  needOpenList(ws, input.sprintId)
  const now = ctx.now()
  const ticket: Ticket = {
    id: uniqueId(ws, ctx, 'SL'),
    title: cleanTitle(input.title),
    description: '',
    sprintId: input.sprintId,
    status: 'todo',
    order: nextOrder(ws, input.sprintId, 'todo'),
    listOrder: nextListOrder(ws, input.sprintId),
    createdAt: now,
    updatedAt: now,
    completedAt: null,
  }
  return { ...ws, updatedAt: now, tickets: [...ws.tickets, ticket] }
}

export const editTicket = (
  ws: Workspace,
  id: string,
  patch: { title?: string; description?: string },
  ctx: Ctx,
): Workspace => {
  const ticket = needTicket(ws, id)
  const title = patch.title === undefined ? ticket.title : cleanTitle(patch.title)
  const description = patch.description ?? ticket.description
  if (title === ticket.title && description === ticket.description) return ws
  const now = ctx.now()
  return putTickets(ws, [{ ...ticket, title, description, updatedAt: now }], now)
}

/** Flips one Markdown task. Never changes the ticket's status. */
export const toggleTask = (ws: Workspace, id: string, index: number, ctx: Ctx): Workspace =>
  editTicket(
    ws,
    id,
    { description: toggleChecklistItem(needTicket(ws, id).description, index) },
    ctx,
  )

/**
 * Sets status and, for open lanes, position. Without an index the ticket joins
 * the end of the lane. `index` counts the lane's other tickets. Completed is
 * always newest first, so an index is ignored there.
 */
export const placeTicket = (
  ws: Workspace,
  id: string,
  status: Status,
  index: number | undefined,
  ctx: Ctx,
): Workspace => {
  const ticket = needTicket(ws, id)
  const sprint = findSprint(ws, ticket.sprintId)
  if (sprint?.state === 'closed') {
    throw new DomainError('Archived tickets can only be reopened into the Backlog.')
  }
  if (!sprint && status !== 'todo') {
    throw new DomainError('Backlog tickets are always To Do. Move it to a sprint first.')
  }
  if (sprint?.state === 'planned' && status === 'completed') {
    throw new DomainError('Tickets can only be completed in the active sprint.')
  }
  const sameLane = ticket.status === status
  if (sameLane && (status === 'completed' || index === undefined)) return ws

  const now = ctx.now()
  const moved: Ticket = {
    ...ticket,
    status,
    updatedAt: now,
    completedAt: status === 'completed' ? now : null,
    order: nextOrder(ws, ticket.sprintId, status),
  }
  if (status === 'completed' || index === undefined) return putTickets(ws, [moved], now)

  const before = lane(ws, ticket.sprintId, status)
  const others = before.filter((t) => t.id !== id)
  const at = Math.max(0, Math.min(index, others.length))
  const next = [...others.slice(0, at), moved, ...others.slice(at)]
  if (sameLane && next.every((t, i) => t.id === before[i]?.id)) return ws
  return putTickets(
    ws,
    next.map((t, order) => (t.order === order ? t : { ...t, order })),
    now,
  )
}

/** Transfers a ticket between open lists, keeping its ID and content. */
export const moveTicket = (
  ws: Workspace,
  id: string,
  sprintId: string | null,
  ctx: Ctx,
): Workspace => {
  const ticket = needTicket(ws, id)
  if (isArchived(ws, ticket)) {
    throw new DomainError('Archived tickets can only be reopened into the Backlog.')
  }
  needOpenList(ws, sprintId)
  if (ticket.sprintId === sprintId) return ws
  const now = ctx.now()
  // Completed work goes back to the status its return arrow would give it.
  const openStatus: Status = ticket.status === 'completed' ? 'in_progress' : ticket.status
  const status: Status = sprintId === null ? 'todo' : openStatus
  return putTickets(
    ws,
    [
      {
        ...ticket,
        sprintId,
        status,
        completedAt: null,
        order: nextOrder(ws, sprintId, status),
        listOrder: nextListOrder(ws, sprintId),
        updatedAt: now,
      },
    ],
    now,
  )
}

/** Brings an archived ticket back as open Backlog work. The sprint and its totals stay put. */
export const reopenTicket = (ws: Workspace, id: string, ctx: Ctx): Workspace => {
  const ticket = needTicket(ws, id)
  if (!isArchived(ws, ticket)) throw new DomainError('Only archived tickets can be reopened.')
  const now = ctx.now()
  return putTickets(ws, [{ ...toBacklog(ws, ticket), updatedAt: now }], now)
}

const toBacklog = (ws: Workspace, ticket: Ticket): Ticket => ({
  ...ticket,
  sprintId: null,
  status: 'todo',
  completedAt: null,
  order: nextOrder(ws, null, 'todo'),
  listOrder: nextListOrder(ws, null),
})

// ---- trash -----------------------------------------------------------------

export const deleteTicket = (ws: Workspace, id: string, ctx: Ctx): Workspace => {
  const ticket = needTicket(ws, id)
  const now = ctx.now()
  return {
    ...ws,
    updatedAt: now,
    tickets: ws.tickets.filter((t) => t.id !== id),
    trash: [{ ticket, deletedAt: now }, ...ws.trash],
  }
}

export const restoreTicket = (ws: Workspace, id: string, ctx: Ctx): Workspace => {
  const entry = ws.trash.find((e) => e.ticket.id === id)
  if (!entry) throw new DomainError('That ticket is no longer in Trash.')
  const { ticket } = entry
  const sprint = findSprint(ws, ticket.sprintId)
  const priorLocationValid =
    ticket.sprintId === null ||
    (sprint !== undefined && (sprint.state !== 'closed' || ticket.status === 'completed'))
  const now = ctx.now()
  const base = { ...ws, updatedAt: now, trash: ws.trash.filter((e) => e !== entry) }
  if (!priorLocationValid) {
    return { ...base, tickets: [...ws.tickets, { ...toBacklog(ws, ticket), updatedAt: now }] }
  }
  // Positions may have been renumbered since: slot back in, then renumber the lane.
  const restored = { ...base, tickets: [...ws.tickets, ticket] }
  if (ticket.status === 'completed') return restored
  const others = lane(ws, ticket.sprintId, ticket.status)
  const at = others.filter((t) => t.order < ticket.order).length
  const next = [...others.slice(0, at), ticket, ...others.slice(at)]
  return putTickets(
    restored,
    next.map((t, order) => ({ ...t, order })),
    now,
  )
}

/** Permanently removes one trashed ticket, or all of them. */
export const purgeTrash = (ws: Workspace, id: string | 'all', ctx: Ctx): Workspace => ({
  ...ws,
  updatedAt: ctx.now(),
  trash: id === 'all' ? [] : ws.trash.filter((e) => e.ticket.id !== id),
})

// ---- sprints ---------------------------------------------------------------

export interface SprintInput {
  name: string
  plannedStart: string | null
  plannedEnd: string | null
}

const cleanSprint = (input: SprintInput): SprintInput => {
  const name = input.name.trim()
  if (!name) throw new DomainError('A sprint needs a name.')
  const plannedStart = input.plannedStart || null
  const plannedEnd = input.plannedEnd || null
  if (plannedStart && plannedEnd && plannedEnd < plannedStart) {
    throw new DomainError('The end date cannot be before the start date.')
  }
  return { name, plannedStart, plannedEnd }
}

export const createSprint = (ws: Workspace, input: SprintInput, ctx: Ctx): Workspace => ({
  ...ws,
  updatedAt: ctx.now(),
  sprints: [
    ...ws.sprints,
    {
      id: uniqueId(ws, ctx, 'SP'),
      ...cleanSprint(input),
      state: 'planned',
      startedAt: null,
      closedAt: null,
      closingSummary: null,
    },
  ],
})

const putSprint = (ws: Workspace, sprint: Sprint, now: string): Workspace => ({
  ...ws,
  updatedAt: now,
  sprints: ws.sprints.map((s) => (s.id === sprint.id ? sprint : s)),
})

export const editSprint = (
  ws: Workspace,
  id: string,
  input: SprintInput,
  ctx: Ctx,
): Workspace => {
  const sprint = needSprint(ws, id)
  if (sprint.state === 'closed') throw new DomainError('A closed sprint cannot be edited.')
  return putSprint(ws, { ...sprint, ...cleanSprint(input) }, ctx.now())
}

export const startSprint = (ws: Workspace, id: string, ctx: Ctx): Workspace => {
  const sprint = needSprint(ws, id)
  if (sprint.state !== 'planned') throw new DomainError('Only a planned sprint can be started.')
  const current = activeSprint(ws)
  if (current) throw new DomainError(`Close ${current.name} before starting another sprint.`)
  const now = ctx.now()
  // Initial priority is the Planning list order within each lane.
  const counters: Record<Status, number> = { todo: 0, in_progress: 0, completed: 0 }
  const ordered = listTickets(ws, id).map((t) => ({ ...t, order: counters[t.status]++ }))
  return putSprint(putTickets(ws, ordered, now), { ...sprint, state: 'active', startedAt: now }, now)
}

/**
 * Archives completed tickets, transfers every unfinished one and records the
 * totals in a single step. `rollover` must be given explicitly (null = Backlog)
 * whenever unfinished tickets exist.
 */
export const closeSprint = (
  ws: Workspace,
  id: string,
  rollover: string | null | undefined,
  ctx: Ctx,
): Workspace => {
  const sprint = needSprint(ws, id)
  if (sprint.state !== 'active') throw new DomainError('Only the active sprint can be closed.')
  const all = listTickets(ws, id)
  const unfinished = all.filter((t) => t.status !== 'completed')
  const now = ctx.now()
  let next = ws
  if (unfinished.length > 0) {
    if (rollover === undefined) throw new DomainError('Choose where unfinished tickets should go.')
    if (rollover !== null && needSprint(ws, rollover).state !== 'planned') {
      throw new DomainError('Unfinished tickets can go to the Backlog or a planned sprint.')
    }
    for (const t of unfinished) next = moveTicket(next, t.id, rollover, { ...ctx, now: () => now })
  }
  return putSprint(
    next,
    {
      ...sprint,
      state: 'closed',
      closedAt: now,
      closingSummary: {
        completed: all.length - unfinished.length,
        total: all.length,
        rolledOver: unfinished.length,
      },
    },
    now,
  )
}

export const deleteSprint = (ws: Workspace, id: string, ctx: Ctx): Workspace => {
  const sprint = needSprint(ws, id)
  if (sprint.state !== 'planned') throw new DomainError('Only a planned sprint can be deleted.')
  if (listTickets(ws, id).length > 0) {
    throw new DomainError(`Move the tickets out of ${sprint.name} before deleting it.`)
  }
  return { ...ws, updatedAt: ctx.now(), sprints: ws.sprints.filter((s) => s.id !== id) }
}
