/** The portable workspace contract (schema version 1). See README "File format". */
export const SCHEMA_VERSION = 1

export type Status = 'todo' | 'in_progress' | 'completed'
export type OpenStatus = Exclude<Status, 'completed'>
export type SprintState = 'planned' | 'active' | 'closed'

export interface ClosingSummary {
  completed: number
  total: number
  rolledOver: number
}

export interface Sprint {
  id: string
  name: string
  state: SprintState
  /** Optional calendar dates, YYYY-MM-DD. Informational only. */
  plannedStart: string | null
  plannedEnd: string | null
  /** UTC timestamps of the real events. */
  startedAt: string | null
  closedAt: string | null
  closingSummary: ClosingSummary | null
}

export interface Ticket {
  id: string
  title: string
  /** Markdown source. Checklists are derived from it, never stored separately. */
  description: string
  /** null means Backlog. */
  sprintId: string | null
  status: Status
  /** Priority within an open lane of the active sprint. */
  order: number
  /** Order of addition to the current list; drives Planning. */
  listOrder: number
  createdAt: string
  updatedAt: string
  completedAt: string | null
}

export interface TrashEntry {
  ticket: Ticket
  deletedAt: string
}

export interface Workspace {
  schemaVersion: typeof SCHEMA_VERSION
  workspaceId: string
  updatedAt: string
  sprints: Sprint[]
  tickets: Ticket[]
  trash: TrashEntry[]
}

/** Clock and ID source, injected so operations stay pure and testable. */
export interface Ctx {
  now(): string
  newId(prefix: string): string
}

/** A rule violation whose message is safe to show to the user. */
export class DomainError extends Error {
  override name = 'DomainError'
}

export const STATUS_LABEL: Record<Status, string> = {
  todo: 'To Do',
  in_progress: 'In Progress',
  completed: 'Completed',
}
