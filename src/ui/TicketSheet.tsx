import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import { toggleChecklistItem } from '../domain/checklist'
import { deleteTicket, editTicket, moveTicket, placeTicket, reopenTicket } from '../domain/operations'
import { findSprint, findTicket, lane, locationName, moveDestinations } from '../domain/selectors'
import { STATUS_LABEL, type Status, type Ticket } from '../domain/types'
import { useAppState, useUi } from './context'
import { Icon } from './icons'
import { Markdown } from './Markdown'
import { Sheet } from './Sheet'

export const TicketSheet = ({ id }: { id: string }) => {
  const { close } = useUi()
  const ticket = findTicket(useAppState().workspace, id)
  if (!ticket) {
    return (
      <Sheet title="Ticket unavailable" onClose={close}>
        <p className="muted">This ticket was moved to Trash or removed.</p>
      </Sheet>
    )
  }
  return <Details ticket={ticket} />
}

let visits = 0

const Details = ({ ticket }: { ticket: Ticket }) => {
  const { store, open, close } = useUi()
  const { workspace: ws } = useAppState()
  // null = untouched, so the sheet always shows the stored value otherwise.
  const [titleDraft, setTitleDraft] = useState<string | null>(null)
  const [textDraft, setTextDraft] = useState<string | null>(null)
  const [editing, setEditing] = useState(false)
  const [menu, setMenu] = useState(false)
  const titleField = useRef<HTMLTextAreaElement>(null)
  const textField = useRef<HTMLTextAreaElement>(null)

  const sprint = findSprint(ws, ticket.sprintId)
  const archived = sprint?.state === 'closed'
  const title = titleDraft ?? ticket.title
  const description = textDraft ?? ticket.description
  const blankTitle = title.trim() === ''

  // Edits from this visit share one undo step, however often they were saved.
  const [group] = useState(() => `edit-${ticket.id}-${++visits}`)

  const save = () => {
    const patch = {
      ...(titleDraft !== null && !blankTitle && { title: titleDraft }),
      ...(textDraft !== null && { description: textDraft }),
    }
    if (Object.keys(patch).length > 0) {
      store.commit('Ticket edited', (w, ctx) => editTicket(w, ticket.id, patch, ctx), {
        quiet: true,
        group,
      })
    }
  }
  const flush = () => {
    save()
    setTitleDraft(null)
    setTextDraft(null)
  }
  const dismiss = () => {
    flush()
    close()
    store.announce(group)
  }

  // Save during pauses in typing, so that a crash costs a second of work at most.
  const onPause = useEffectEvent(save)
  useEffect(() => {
    if (titleDraft === null && textDraft === null) return
    const timer = setTimeout(() => onPause(), 800)
    return () => clearTimeout(timer)
  }, [titleDraft, textDraft])

  // And at once when the app goes to the background, where phones may end it.
  const onHide = useEffectEvent(() => {
    if (document.visibilityState === 'hidden') save()
  })
  useEffect(() => {
    const handler = () => onHide()
    document.addEventListener('visibilitychange', handler)
    return () => document.removeEventListener('visibilitychange', handler)
  }, [])

  useLayoutEffect(() => {
    const el = titleField.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }, [title])

  useEffect(() => {
    if (editing) textField.current?.focus()
  }, [editing])

  const setStatus = (status: Status) => {
    flush()
    store.commit(`Moved to ${STATUS_LABEL[status]}`, (w, ctx) =>
      placeTicket(w, ticket.id, status, undefined, ctx),
    )
  }
  const statuses: Status[] =
    sprint?.state === 'active'
      ? ['todo', 'in_progress', 'completed']
      : sprint?.state === 'planned'
        ? ['todo', 'in_progress']
        : []

  const peers =
    sprint?.state === 'active' && ticket.status !== 'completed'
      ? lane(ws, sprint.id, ticket.status)
      : []
  const position = peers.findIndex((t) => t.id === ticket.id)
  const reorder = (index: number) => {
    flush()
    store.commit('Priority changed', (w, ctx) =>
      placeTicket(w, ticket.id, ticket.status, index, ctx),
    )
  }

  return (
    <Sheet
      title="Ticket details"
      titleHidden
      tall
      onClose={dismiss}
      actions={
        <div className="menu-anchor">
          <button
            className="icon-button"
            aria-label="Ticket actions"
            aria-expanded={menu}
            onClick={() => setMenu(!menu)}
          >
            <Icon name="more" />
          </button>
          {menu && (
            <div className="popover">
              <button
                className="danger"
                onClick={() => {
                  flush()
                  close()
                  store.commit('Ticket deleted', (w, ctx) => deleteTicket(w, ticket.id, ctx))
                }}
              >
                Delete ticket
              </button>
            </div>
          )}
        </div>
      }
    >
      <textarea
        ref={titleField}
        className="title-field"
        rows={1}
        value={title}
        aria-label="Title"
        aria-invalid={blankTitle}
        enterKeyHint="done"
        onChange={(e) => setTitleDraft(e.target.value.replace(/\n/g, ' '))}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
            e.preventDefault()
            e.currentTarget.blur()
          }
        }}
      />
      {blankTitle && (
        <p className="field-error" role="alert">
          A title is required. The previous one will be kept.
        </p>
      )}

      <div className="facts">
        {statuses.length > 0 ? (
          <div className="segmented" role="group" aria-label="Status">
            {statuses.map((s) => (
              <button
                key={s}
                aria-pressed={ticket.status === s}
                onClick={() => s !== ticket.status && setStatus(s)}
              >
                <span className={`dot ${s}`} aria-hidden="true" />
                {STATUS_LABEL[s]}
              </button>
            ))}
          </div>
        ) : (
          <p className="fact">
            <span>Status</span>
            <span className="fact-value">
              <span className={`dot ${ticket.status}`} aria-hidden="true" />
              {STATUS_LABEL[ticket.status]}
            </span>
          </p>
        )}
        {archived ? (
          <>
            <p className="fact">
              <span>Archived in</span>
              <span className="fact-value">{sprint.name}</span>
            </p>
            <button
              className="fact link"
              onClick={() => {
                flush()
                store.commit('Reopened in Backlog', (w, ctx) => reopenTicket(w, ticket.id, ctx))
              }}
            >
              Reopen ticket
              <span className="fact-hint">Moves to Backlog as To Do</span>
            </button>
          </>
        ) : (
          <button
            className="fact"
            onClick={() => {
              flush()
              open({ type: 'move', id: ticket.id })
            }}
          >
            <span>{ticket.sprintId ? 'Sprint' : 'List'}</span>
            <span className="fact-value action">{locationName(ws, ticket.sprintId)} · Move</span>
          </button>
        )}
        {peers.length > 1 && (
          <div className="fact">
            <span>
              Priority {position + 1} of {peers.length}
            </span>
            <span className="fact-buttons">
              <button
                className="icon-button"
                aria-label="Move to top"
                disabled={position === 0}
                onClick={() => reorder(0)}
              >
                <Icon name="top" />
              </button>
              <button
                className="icon-button"
                aria-label="Move up"
                disabled={position === 0}
                onClick={() => reorder(position - 1)}
              >
                <Icon name="up" />
              </button>
              <button
                className="icon-button"
                aria-label="Move down"
                disabled={position === peers.length - 1}
                onClick={() => reorder(position + 1)}
              >
                <Icon name="down" />
              </button>
            </span>
          </div>
        )}
      </div>

      <div className="description-head">
        <h3>Description</h3>
        {editing ? (
          <button
            className="text-button"
            onClick={() => {
              setEditing(false)
              flush()
            }}
          >
            Done
          </button>
        ) : (
          <button
            className="icon-button"
            aria-label="Edit description"
            onClick={() => setEditing(true)}
          >
            <Icon name="edit" size={20} />
          </button>
        )}
      </div>
      {editing ? (
        <textarea
          ref={textField}
          className="text-field"
          aria-label="Description in Markdown"
          placeholder="Write in Markdown. Use - [ ] for a checklist."
          value={description}
          onChange={(e) => setTextDraft(e.target.value)}
        />
      ) : description.trim() ? (
        <Markdown
          source={description}
          onToggle={(i) =>
            store.commit(
              'Checklist updated',
              (w, ctx) =>
                editTicket(w, ticket.id, { description: toggleChecklistItem(description, i) }, ctx),
              { quiet: true },
            )
          }
        />
      ) : (
        <button className="description-empty" onClick={() => setEditing(true)}>
          Add a description
        </button>
      )}
      <p className="ticket-id">{ticket.id}</p>
    </Sheet>
  )
}

export const MoveSheet = ({ id }: { id: string }) => {
  const { store, close } = useUi()
  const { workspace: ws } = useAppState()
  const ticket = findTicket(ws, id)
  if (!ticket) return null
  const was = ticket.status
  return (
    <Sheet title="Move to" onClose={close}>
      <p className="muted clamp">{ticket.title}</p>
      {was === 'completed' && (
        <p className="muted">It will return to open work, because only open tickets move.</p>
      )}
      <div className="choices">
        {moveDestinations(ws, ticket).map((d) => (
          <button
            key={d.sprintId ?? 'backlog'}
            onClick={() => {
              close()
              store.commit(`Moved to ${d.name}`, (w, ctx) => moveTicket(w, id, d.sprintId, ctx))
            }}
          >
            {d.name}
            {d.kind === 'active' && <span className="pill">Active</span>}
          </button>
        ))}
        {moveDestinations(ws, ticket).length === 0 && (
          <p className="muted">Create a sprint first. There is nowhere else to move this yet.</p>
        )}
      </div>
    </Sheet>
  )
}
