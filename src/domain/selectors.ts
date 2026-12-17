import type { Sprint, Status, Ticket, Workspace } from './types'

export const activeSprint = (ws: Workspace): Sprint | undefined =>
  ws.sprints.find((s) => s.state === 'active')

export const plannedSprints = (ws: Workspace): Sprint[] =>
  ws.sprints.filter((s) => s.state === 'planned')

/** Most recently closed first. */
export const closedSprints = (ws: Workspace): Sprint[] =>
  ws.sprints
    .filter((s) => s.state === 'closed')
    .sort((a, b) => (b.closedAt ?? '').localeCompare(a.closedAt ?? ''))

export const findSprint = (ws: Workspace, id: string | null): Sprint | undefined =>
  id === null ? undefined : ws.sprints.find((s) => s.id === id)

export const findTicket = (ws: Workspace, id: string): Ticket | undefined =>
  ws.tickets.find((t) => t.id === id)

export const locationName = (ws: Workspace, sprintId: string | null): string =>
  sprintId === null ? 'Backlog' : (findSprint(ws, sprintId)?.name ?? 'Unknown sprint')

const byOrder = (a: Ticket, b: Ticket) =>
  a.order - b.order || a.listOrder - b.listOrder || a.id.localeCompare(b.id)

const byNewestCompletion = (a: Ticket, b: Ticket) =>
  (b.completedAt ?? '').localeCompare(a.completedAt ?? '') || byOrder(b, a)

/** Tickets of one board lane, in display order. */
export const lane = (ws: Workspace, sprintId: string | null, status: Status): Ticket[] =>
  ws.tickets
    .filter((t) => t.sprintId === sprintId && t.status === status)
    .sort(status === 'completed' ? byNewestCompletion : byOrder)

/** Tickets of one Planning list in order of addition. */
export const listTickets = (ws: Workspace, sprintId: string | null): Ticket[] =>
  ws.tickets
    .filter((t) => t.sprintId === sprintId)
    .sort((a, b) => a.listOrder - b.listOrder || byOrder(a, b))

export const progress = (ws: Workspace, sprintId: string) => {
  const tickets = ws.tickets.filter((t) => t.sprintId === sprintId)
  return {
    total: tickets.length,
    completed: tickets.filter((t) => t.status === 'completed').length,
  }
}

export interface Destination {
  sprintId: string | null
  name: string
  kind: 'active' | 'planned' | 'backlog'
}

/** Every open list a ticket could move to: never a closed sprint or where it already is. */
export const moveDestinations = (ws: Workspace, ticket: Ticket): Destination[] => {
  const all: Destination[] = []
  const active = activeSprint(ws)
  if (active) all.push({ sprintId: active.id, name: active.name, kind: 'active' })
  for (const s of plannedSprints(ws)) all.push({ sprintId: s.id, name: s.name, kind: 'planned' })
  all.push({ sprintId: null, name: 'Backlog', kind: 'backlog' })
  return all.filter((d) => d.sprintId !== ticket.sprintId)
}

export interface SearchGroup {
  key: string
  name: string
  kind: 'Active' | 'Planned' | 'Backlog' | 'Archived'
  tickets: Ticket[]
}

/** Every word must appear somewhere in the title, Markdown, ticket ID or sprint name. */
export const search = (ws: Workspace, query: string): SearchGroup[] => {
  const terms = query.toLocaleLowerCase().split(/\s+/).filter(Boolean)
  if (terms.length === 0) return []
  const group = (
    key: string,
    name: string,
    kind: SearchGroup['kind'],
    sprintId: string | null,
  ): SearchGroup => ({
    key,
    name,
    kind,
    tickets: listTickets(ws, sprintId).filter((t) => {
      const text = `${t.title}\n${t.description}\n${t.id}\n${name}`.toLocaleLowerCase()
      return terms.every((term) => text.includes(term))
    }),
  })
  const active = activeSprint(ws)
  return [
    ...(active ? [group(active.id, active.name, 'Active', active.id)] : []),
    ...plannedSprints(ws).map((s) => group(s.id, s.name, 'Planned', s.id)),
    group('backlog', 'Backlog', 'Backlog', null),
    ...closedSprints(ws).map((s) => group(s.id, s.name, 'Archived', s.id)),
  ].filter((g) => g.tickets.length > 0)
}

export const nextSprintName = (ws: Workspace): string => {
  const highest = ws.sprints.reduce((max, s) => {
    const n = /^Sprint (\d{1,6})$/i.exec(s.name.trim())
    return n ? Math.max(max, Number(n[1])) : max
  }, 0)
  return `Sprint ${String(highest + 1).padStart(2, '0')}`
}
