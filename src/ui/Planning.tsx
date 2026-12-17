import { useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { moveTicket, startSprint } from '../domain/operations'
import { activeSprint, closedSprints, listTickets, plannedSprints } from '../domain/selectors'
import type { Sprint, Ticket } from '../domain/types'
import { AddTicket } from './AddTicket'
import { useAppState, useUi } from './context'
import { Header } from './Header'
import { Icon } from './icons'

const REVEAL = 92
const SEND = 96

interface RowProps {
  ticket: Ticket
  /** Name of the active sprint when this row can be sent there. */
  sendTo: string | null
  movable: boolean
  revealed: boolean
  onReveal(id: string | null): void
  onSend(id: string): void
}

const Row = ({ ticket, sendTo, movable, revealed, onReveal, onSend }: RowProps) => {
  const { open } = useUi()
  const [dx, setDx] = useState<number | null>(null)
  const gesture = useRef<{ x: number; y: number; base: number; swiping: boolean } | null>(null)
  const swiped = useRef(false)

  const down = (e: PointerEvent) => {
    swiped.current = false
    if (!movable || e.button !== 0) return
    gesture.current = { x: e.clientX, y: e.clientY, base: revealed ? -REVEAL : 0, swiping: false }
  }
  const move = (e: PointerEvent) => {
    const g = gesture.current
    if (!g) return
    const mx = e.clientX - g.x
    if (!g.swiping) {
      if (Math.abs(e.clientY - g.y) > 10) gesture.current = null
      else if (Math.abs(mx) > 10) {
        g.swiping = true
        swiped.current = true
        e.currentTarget.setPointerCapture(e.pointerId)
      }
      return
    }
    setDx(Math.max(-REVEAL - 24, Math.min(g.base + mx, sendTo ? SEND + 48 : 0)))
  }
  const end = (commit: boolean) => {
    const g = gesture.current
    gesture.current = null
    if (g?.swiping && commit && dx !== null) {
      if (dx >= SEND) {
        onReveal(null)
        onSend(ticket.id)
      } else onReveal(dx < -REVEAL / 2 ? ticket.id : null)
    }
    setDx(null)
  }
  const offset = dx ?? (revealed ? -REVEAL : 0)

  return (
    <li className="row" data-row-id={ticket.id}>
      {sendTo && offset > 0 && (
        <div className={`row-send${offset >= SEND ? ' armed' : ''}`} aria-hidden="true">
          <Icon name="arrow" size={18} /> {sendTo}
        </div>
      )}
      {movable && (
        <button
          className={`row-move${offset < 0 ? '' : ' covered'}`}
          aria-label={`Move ${ticket.title}`}
          onFocus={() => onReveal(ticket.id)}
          onClick={() => {
            onReveal(null)
            open({ type: 'move', id: ticket.id })
          }}
        >
          Move
        </button>
      )}
      <button
        className={`row-main${dx === null ? ' settling' : ''}${movable && ticket.status === 'completed' ? ' done' : ''}`}
        style={{ transform: `translateX(${offset}px)` }}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={() => end(true)}
        onPointerCancel={() => end(false)}
        onClick={() => {
          if (swiped.current) return
          if (revealed) onReveal(null)
          else open({ type: 'ticket', id: ticket.id })
        }}
      >
        <span>{ticket.title}</span>
        {ticket.status === 'completed' && <span className="sr-only">, completed</span>}
      </button>
    </li>
  )
}

const dateRange = ({ plannedStart, plannedEnd }: Sprint): string | null => {
  const show = (d: string) =>
    new Date(`${d}T00:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
  if (plannedStart && plannedEnd) return `${show(plannedStart)} – ${show(plannedEnd)}`
  if (plannedStart) return `From ${show(plannedStart)}`
  return plannedEnd ? `Until ${show(plannedEnd)}` : null
}

interface SectionProps {
  name: string
  count: number
  open: boolean
  onToggle(): void
  pill?: string
  note?: string | null
  actions?: ReactNode
  nested?: boolean
  children: ReactNode
}

const Section = (p: SectionProps) => (
  <section
    className={`section${p.nested ? ' nested' : ''}${p.pill ? ' current' : ''}`}
    aria-label={p.name}
  >
    <div className="section-head">
      <button className="section-toggle" aria-expanded={p.open} onClick={p.onToggle}>
        <span className="section-text">
          <span className="section-title">
            <span className="section-name">{p.name}</span>
            {p.pill && <span className="pill">{p.pill}</span>}
            <span className="section-count" aria-label={`${p.count} items`}>
              {p.count}
            </span>
          </span>
          {p.note && <span className="section-note">{p.note}</span>}
        </span>
      </button>
      <div className="section-actions">
        {p.actions}
        {/* Pointer convenience only: the heading button above is the accessible control. */}
        <button
          className={`icon-button chevron${p.open ? ' open' : ''}`}
          tabIndex={-1}
          aria-hidden="true"
          onClick={p.onToggle}
        >
          <Icon name="chevron" />
        </button>
      </div>
    </div>
    {p.open && p.children}
  </section>
)

export const Planning = () => {
  const { store, open } = useUi()
  const { workspace: ws } = useAppState()
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})
  const [revealed, setRevealed] = useState<string | null>(null)
  const active = activeSprint(ws)
  const archive = closedSprints(ws)

  const isOpen = (key: string, initially: boolean) => expanded[key] ?? initially
  const toggle = (key: string, initially: boolean) => () =>
    setExpanded((e) => ({ ...e, [key]: !(e[key] ?? initially) }))

  const send = (id: string) => {
    if (active) {
      store.commit(`Moved to ${active.name}`, (w, ctx) => moveTicket(w, id, active.id, ctx))
    }
  }
  const rows = (sprintId: string | null, movable: boolean) => {
    const tickets = listTickets(ws, sprintId)
    if (tickets.length === 0) return <p className="list-empty">No tickets</p>
    return (
      <ul className="rows">
        {tickets.map((t) => (
          <Row
            key={t.id}
            ticket={t}
            movable={movable}
            sendTo={movable && active && active.id !== sprintId ? active.name : null}
            revealed={revealed === t.id}
            onReveal={setRevealed}
            onSend={send}
          />
        ))}
      </ul>
    )
  }
  const moreButton = (s: Sprint) => (
    <button
      className="icon-button"
      aria-label={`More for ${s.name}`}
      onClick={() => open({ type: 'sprintActions', id: s.id })}
    >
      <Icon name="more" />
    </button>
  )

  return (
    <>
      <Header title="Planning" />
      <div className="planning">
        {active && (
          <Section
            name={active.name}
            pill="Active"
            note={dateRange(active)}
            count={listTickets(ws, active.id).length}
            open={isOpen(active.id, false)}
            onToggle={toggle(active.id, false)}
            actions={
              <>
                <button
                  className="text-button"
                  aria-label={`Close ${active.name}`}
                  onClick={() => open({ type: 'closeSprint', id: active.id })}
                >
                  Close
                </button>
                {moreButton(active)}
              </>
            }
          >
            {rows(active.id, true)}
            <AddTicket sprintId={active.id} listName={active.name} />
          </Section>
        )}
        {plannedSprints(ws).map((s) => (
          <Section
            key={s.id}
            name={s.name}
            note={dateRange(s)}
            count={listTickets(ws, s.id).length}
            open={isOpen(s.id, true)}
            onToggle={toggle(s.id, true)}
            actions={
              <>
                <button
                  className="text-button"
                  aria-label={`Start ${s.name}`}
                  aria-disabled={active !== undefined}
                  onClick={() =>
                    store.commit(`${s.name} started`, (w, ctx) => startSprint(w, s.id, ctx))
                  }
                >
                  Start
                </button>
                {moreButton(s)}
              </>
            }
          >
            {rows(s.id, true)}
            <AddTicket sprintId={s.id} listName={s.name} />
          </Section>
        ))}
        <Section
          name="Backlog"
          count={listTickets(ws, null).length}
          open={isOpen('backlog', true)}
          onToggle={toggle('backlog', true)}
        >
          {rows(null, true)}
          <AddTicket sprintId={null} listName="Backlog" />
        </Section>
        <button
          className="section new-sprint"
          onClick={() => open({ type: 'sprint', id: null })}
        >
          <Icon name="plus" size={20} /> New sprint
        </button>
        <Section
          name="Archive"
          count={archive.length}
          open={isOpen('archive', false)}
          onToggle={toggle('archive', false)}
        >
          {archive.length === 0 && <p className="list-empty">Closed sprints appear here</p>}
          {archive.map((s) => {
            const summary = s.closingSummary
            const kept = listTickets(ws, s.id).length
            return (
              <Section
                key={s.id}
                nested
                name={s.name}
                count={kept}
                note={
                  summary &&
                  `Closed with ${summary.completed} of ${summary.total} completed · ${summary.rolledOver} rolled over · ${kept} archived now`
                }
                open={isOpen(s.id, false)}
                onToggle={toggle(s.id, false)}
              >
                {rows(s.id, false)}
              </Section>
            )
          })}
        </Section>
      </div>
    </>
  )
}
