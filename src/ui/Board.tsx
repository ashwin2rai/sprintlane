import { Fragment, memo, useEffect, useRef, useState } from 'react'
import { checklistCount } from '../domain/checklist'
import { placeTicket } from '../domain/operations'
import { activeSprint, lane, progress } from '../domain/selectors'
import { STATUS_LABEL, type Sprint, type Status, type Ticket } from '../domain/types'
import { AddTicket } from './AddTicket'
import { useAppState, useUi } from './context'
import { attachBoardDrag, type DragView } from './drag'
import { Header } from './Header'
import { Icon, type IconName } from './icons'
import { scrollMotion } from './motion'

const STATUSES: Status[] = ['todo', 'in_progress', 'completed']

interface Quick {
  to: Status
  icon: IconName
  label: string
  look: 'forward' | 'finish' | 'return'
}

/**
 * One-tap actions per lane. With two, they take opposite bottom corners so that
 * the middle of the card stays free for opening it.
 */
const QUICK: Record<Status, Quick[]> = {
  todo: [{ to: 'in_progress', icon: 'arrow', label: 'Start', look: 'forward' }],
  in_progress: [
    { to: 'todo', icon: 'arrowLeft', label: 'Return to To Do', look: 'return' },
    { to: 'completed', icon: 'check', label: 'Complete', look: 'finish' },
  ],
  completed: [{ to: 'in_progress', icon: 'back', label: 'Return to In Progress', look: 'return' }],
}

interface CardProps {
  ticket: Ticket
  lifted: boolean
  arrived: boolean
  onOpen(id: string): void
  onQuick(id: string, to: Status): void
}

const Card = memo(({ ticket, lifted, arrived, onOpen, onQuick }: CardProps) => {
  const { done, total } = checklistCount(ticket.description)
  return (
    <li
      className={`card${lifted ? ' lifted' : ''}${arrived ? ' arrived' : ''}`}
      data-card-id={ticket.id}
    >
      <button className="card-body" onClick={() => onOpen(ticket.id)}>
        <span className="card-title">{ticket.title}</span>
        {total > 0 && (
          <span className="card-count" aria-label={`${done} of ${total} checklist items done`}>
            {done}/{total}
          </span>
        )}
      </button>
      <div className={`card-actions${QUICK[ticket.status].length > 1 ? ' pair' : ''}`}>
        {QUICK[ticket.status].map(({ to, icon, label, look }) => (
          <button
            key={to}
            data-quick
            className={`card-action ${look}`}
            aria-label={`${label}: ${ticket.title}`}
            onClick={() => onQuick(ticket.id, to)}
          >
            <Icon name={icon} />
          </button>
        ))}
      </div>
    </li>
  )
})
Card.displayName = 'Card'

const Columns = ({ sprint }: { sprint: Sprint }) => {
  const { store, open } = useUi()
  const { workspace } = useAppState()
  const board = useRef<HTMLDivElement>(null)
  const [drag, setDrag] = useState<DragView | null>(null)
  const [arrived, setArrived] = useState<string | null>(null)
  const [stop, setStop] = useState(0)

  useEffect(() => {
    const el = board.current
    if (!el) return
    return attachBoardDrag(el, {
      onChange: setDrag,
      onDrop: (id, status, index) => {
        const from = store.get().workspace.tickets.find((t) => t.id === id)?.status
        setArrived(id)
        store.commit(
          from === status ? 'Priority changed' : `Moved to ${STATUS_LABEL[status]}`,
          (ws, ctx) => placeTicket(ws, id, status, index, ctx),
        )
      },
    })
  }, [store])

  const onOpen = (id: string) => open({ type: 'ticket', id })
  const onQuick = (id: string, to: Status) => {
    setArrived(id)
    store.commit(`Moved to ${STATUS_LABEL[to]}`, (ws, ctx) =>
      placeTicket(ws, id, to, undefined, ctx),
    )
  }
  const goTo = (i: number) => {
    const el = board.current
    el?.scrollTo({ left: i === 0 ? 0 : el.scrollWidth, behavior: scrollMotion() })
  }

  return (
    <>
      <div
        ref={board}
        className={`board${drag ? ' dragging' : ''}`}
        onScroll={(e) => {
          const el = e.currentTarget
          if (e.target !== el) return
          setStop(el.scrollLeft > (el.scrollWidth - el.clientWidth) / 2 ? 1 : 0)
        }}
      >
        {STATUSES.map((status) => {
          const tickets = lane(workspace, sprint.id, status)
          const target = drag && !drag.outside && drag.over === status
          const others = tickets.filter((t) => t.id !== drag?.id)
          const gapBefore = drag?.over === status ? (others[drag.index]?.id ?? 'end') : null
          const gap = drag && (
            <li className="drop-gap" data-gap aria-hidden="true" style={{ height: drag.height }} />
          )
          return (
            <section
              key={status}
              className={`lane${target ? ' target' : ''}`}
              data-lane={status}
              aria-label={STATUS_LABEL[status]}
            >
              <h2 className="lane-head">
                <span className={`dot ${status}`} aria-hidden="true" />
                <span className="lane-name">{STATUS_LABEL[status]}</span>
                <span className="lane-count" aria-label={`${tickets.length} tickets`}>
                  {tickets.length}
                </span>
              </h2>
              <div className="lane-scroll" data-scroll>
                <ul className="cards" data-cards>
                  {tickets.map((t) => (
                    <Fragment key={t.id}>
                      {gapBefore === t.id && gap}
                      <Card
                        ticket={t}
                        lifted={drag?.id === t.id}
                        arrived={arrived === t.id}
                        onOpen={onOpen}
                        onQuick={onQuick}
                      />
                    </Fragment>
                  ))}
                  {gapBefore === 'end' && gap}
                </ul>
                {status === 'todo' && <AddTicket sprintId={sprint.id} listName="To Do" />}
              </div>
            </section>
          )
        })}
      </div>
      <div className="stops" role="group" aria-label="Visible columns">
        {['To Do and In Progress', 'In Progress and Completed'].map((label, i) => (
          <button
            key={label}
            aria-label={`Show ${label}`}
            aria-current={stop === i}
            onClick={() => goTo(i)}
          />
        ))}
      </div>
    </>
  )
}

export const Board = () => {
  const { setTab } = useUi()
  const { workspace } = useAppState()
  const sprint = activeSprint(workspace)
  if (!sprint) {
    return (
      <>
        <Header title="Active Sprint" />
        <div className="empty">
          <h2>No active sprint</h2>
          <p>Start a planned sprint when you’re ready.</p>
          <button className="primary" onClick={() => setTab('planning')}>
            Go to Planning
          </button>
        </div>
      </>
    )
  }
  const { completed, total } = progress(workspace, sprint.id)
  return (
    <>
      <Header title={sprint.name}>
        <span>
          {completed} of {total} completed
        </span>
      </Header>
      <div
        className="progress"
        role="progressbar"
        aria-label="Sprint progress"
        aria-valuenow={completed}
        aria-valuemin={0}
        aria-valuemax={total}
      >
        <div style={{ width: total ? `${(completed / total) * 100}%` : 0 }} />
      </div>
      <Columns key={sprint.id} sprint={sprint} />
    </>
  )
}
