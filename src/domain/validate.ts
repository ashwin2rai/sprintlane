/** Validation for the versioned JSON contract. Used for imports and for everything read back from storage. */
import {
  SCHEMA_VERSION,
  type ClosingSummary,
  type Sprint,
  type SprintState,
  type Status,
  type Ticket,
  type TrashEntry,
  type Workspace,
} from './types'

export class InvalidWorkspaceError extends Error {
  override name = 'InvalidWorkspaceError'
}

const fail = (message: string): never => {
  throw new InvalidWorkspaceError(message)
}

type Obj = Record<string, unknown>

const obj = (v: unknown, at: string): Obj =>
  typeof v === 'object' && v !== null && !Array.isArray(v)
    ? (v as Obj)
    : fail(`${at} should be an object.`)

const arr = (v: unknown, at: string): unknown[] =>
  Array.isArray(v) ? v : fail(`${at} should be a list.`)

const str = (v: unknown, at: string): string =>
  typeof v === 'string' ? v : fail(`${at} should be text.`)

const filled = (v: unknown, at: string): string =>
  str(v, at).trim() ? (v as string) : fail(`${at} is blank.`)

const num = (v: unknown, at: string): number =>
  typeof v === 'number' && Number.isFinite(v) ? v : fail(`${at} should be a number.`)

const count = (v: unknown, at: string): number =>
  Number.isInteger(v) && (v as number) >= 0 ? (v as number) : fail(`${at} should be a count.`)

const utc = (v: unknown, at: string): string => {
  const s = str(v, at)
  return /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/.test(s) && !Number.isNaN(Date.parse(s))
    ? s
    : fail(`${at} should be a UTC timestamp.`)
}

const calendarDate = (v: unknown, at: string): string => {
  const s = str(v, at)
  const d = new Date(`${s}T00:00:00Z`)
  return /^\d{4}-\d\d-\d\d$/.test(s) && !Number.isNaN(+d) && d.toISOString().startsWith(s)
    ? s
    : fail(`${at} should be a date like 2026-01-31.`)
}

const nullable = <T>(v: unknown, at: string, read: (v: unknown, at: string) => T): T | null =>
  v === null || v === undefined ? null : read(v, at)

const oneOf = <T extends string>(v: unknown, options: readonly T[], at: string): T =>
  options.includes(v as T) ? (v as T) : fail(`${at} should be one of: ${options.join(', ')}.`)

const readSummary = (v: unknown, at: string): ClosingSummary => {
  const o = obj(v, at)
  const summary = {
    completed: count(o.completed, `${at}.completed`),
    total: count(o.total, `${at}.total`),
    rolledOver: count(o.rolledOver, `${at}.rolledOver`),
  }
  if (summary.completed + summary.rolledOver !== summary.total) {
    fail(`${at} totals do not add up.`)
  }
  return summary
}

const readSprint = (v: unknown, i: number): Sprint => {
  const at = `Sprint ${i + 1}`
  const o = obj(v, at)
  const sprint: Sprint = {
    id: filled(o.id, `${at} ID`),
    name: filled(o.name, `${at} name`),
    state: oneOf<SprintState>(o.state, ['planned', 'active', 'closed'], `${at} state`),
    plannedStart: nullable(o.plannedStart, `${at} planned start`, calendarDate),
    plannedEnd: nullable(o.plannedEnd, `${at} planned end`, calendarDate),
    startedAt: nullable(o.startedAt, `${at} start time`, utc),
    closedAt: nullable(o.closedAt, `${at} close time`, utc),
    closingSummary: nullable(o.closingSummary, `${at} closing summary`, readSummary),
  }
  if (sprint.plannedStart && sprint.plannedEnd && sprint.plannedEnd < sprint.plannedStart) {
    fail(`${at} (“${sprint.name}”) ends before it starts.`)
  }
  if (sprint.state !== 'planned' && !sprint.startedAt) fail(`${at} is missing its start time.`)
  if (sprint.state === 'closed' && (!sprint.closedAt || !sprint.closingSummary)) {
    fail(`${at} is closed but has no closing record.`)
  }
  if (sprint.state !== 'closed' && (sprint.closedAt || sprint.closingSummary)) {
    fail(`${at} has a closing record but is not closed.`)
  }
  return sprint
}

const readTicket = (v: unknown, at: string): Ticket => {
  const o = obj(v, at)
  const ticket: Ticket = {
    id: filled(o.id, `${at} ID`),
    title: filled(o.title, `${at} title`),
    description: str(o.description, `${at} description`),
    sprintId: nullable(o.sprintId, `${at} sprint`, filled),
    status: oneOf<Status>(o.status, ['todo', 'in_progress', 'completed'], `${at} status`),
    order: num(o.order, `${at} order`),
    listOrder: num(o.listOrder, `${at} list order`),
    createdAt: utc(o.createdAt, `${at} creation time`),
    updatedAt: utc(o.updatedAt, `${at} update time`),
    completedAt: nullable(o.completedAt, `${at} completion time`, utc),
  }
  if ((ticket.status === 'completed') !== (ticket.completedAt !== null)) {
    fail(`${at} (“${ticket.title}”) has a completion time that contradicts its status.`)
  }
  return ticket
}

const requireUnique = (ids: string[], kind: string) => {
  const seen = new Set<string>()
  for (const id of ids) {
    if (seen.has(id)) fail(`Two ${kind} share the ID “${id}”.`)
    seen.add(id)
  }
}

/** Returns a clean workspace containing only known fields, or throws a readable error. */
export const validateWorkspace = (input: unknown): Workspace => {
  const root = obj(input, 'The workspace')
  if (root.schemaVersion !== SCHEMA_VERSION) {
    fail(
      root.schemaVersion === undefined
        ? 'This is not a Sprintlane workspace: it has no schema version.'
        : `This file uses schema version ${JSON.stringify(root.schemaVersion)}. This app reads version ${SCHEMA_VERSION}.`,
    )
  }
  const sprints = arr(root.sprints, 'Sprints').map(readSprint)
  const tickets = arr(root.tickets, 'Tickets').map((t, i) => readTicket(t, `Ticket ${i + 1}`))
  const trash = arr(root.trash, 'Trash').map((v, i): TrashEntry => {
    const at = `Trash item ${i + 1}`
    const o = obj(v, at)
    return { ticket: readTicket(o.ticket, at), deletedAt: utc(o.deletedAt, `${at} deletion time`) }
  })

  requireUnique(
    sprints.map((s) => s.id),
    'sprints',
  )
  requireUnique([...tickets, ...trash.map((e) => e.ticket)].map((t) => t.id), 'tickets')
  if (sprints.filter((s) => s.state === 'active').length > 1) {
    fail('More than one sprint is active. Only one can be.')
  }
  const byId = new Map(sprints.map((s) => [s.id, s]))
  // Trash may refer to a sprint deleted later; restoring then falls back to Backlog.
  for (const t of tickets) {
    if (t.sprintId === null) {
      if (t.status !== 'todo') fail(`Backlog ticket “${t.title}” should be To Do.`)
      continue
    }
    const sprint = byId.get(t.sprintId)
    if (!sprint) {
      fail(`Ticket “${t.title}” refers to a sprint that is not in the file.`)
    } else if (sprint.state === 'planned' && t.status === 'completed') {
      fail(`Ticket “${t.title}” is completed in a sprint that has not started.`)
    } else if (sprint.state === 'closed' && t.status !== 'completed') {
      fail(`Ticket “${t.title}” is unfinished in a closed sprint.`)
    }
  }
  return {
    schemaVersion: SCHEMA_VERSION,
    workspaceId: filled(root.workspaceId, 'Workspace ID'),
    updatedAt: utc(root.updatedAt, 'Workspace update time'),
    sprints,
    tickets,
    trash,
  }
}

export const parseWorkspace = (text: string): Workspace => {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    return fail('This file is not valid JSON.')
  }
  return validateWorkspace(data)
}

export const serializeWorkspace = (ws: Workspace): string => `${JSON.stringify(ws, null, 2)}\n`
