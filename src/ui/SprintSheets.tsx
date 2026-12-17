import { useState } from 'react'
import { closeSprint, createSprint, deleteSprint, editSprint } from '../domain/operations'
import {
  findSprint,
  listTickets,
  nextSprintName,
  plannedSprints,
  progress,
} from '../domain/selectors'
import { useAppState, useUi } from './context'
import { Sheet } from './Sheet'

export const SprintSheet = ({ id }: { id: string | null }) => {
  const { store, close } = useUi()
  const { workspace } = useAppState()
  const sprint = findSprint(workspace, id)
  const [name, setName] = useState(() => sprint?.name ?? nextSprintName(workspace))
  const [start, setStart] = useState(sprint?.plannedStart ?? '')
  const [end, setEnd] = useState(sprint?.plannedEnd ?? '')
  const backwards = start !== '' && end !== '' && end < start
  return (
    <Sheet title={id ? 'Edit sprint' : 'New sprint'} onClose={close}>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault()
          if (backwards || !name.trim()) return
          const input = { name, plannedStart: start || null, plannedEnd: end || null }
          const ok = id
            ? store.commit('Sprint updated', (w, ctx) => editSprint(w, id, input, ctx))
            : store.commit(`${name.trim()} created`, (w, ctx) => createSprint(w, input, ctx))
          if (ok) close()
        }}
      >
        <label>
          Name
          <input value={name} onChange={(e) => setName(e.target.value)} enterKeyHint="done" />
        </label>
        <div className="form-pair">
          <label>
            Start date (optional)
            <input type="date" value={start} onChange={(e) => setStart(e.target.value)} />
          </label>
          <label>
            End date (optional)
            <input
              type="date"
              value={end}
              min={start || undefined}
              aria-invalid={backwards}
              onChange={(e) => setEnd(e.target.value)}
            />
          </label>
        </div>
        {backwards && (
          <p className="field-error" role="alert">
            The end date cannot be before the start date.
          </p>
        )}
        <p className="muted">Dates are for reference. Sprints start and close only when you say so.</p>
        <button className="primary" disabled={backwards || !name.trim()}>
          {id ? 'Save sprint' : 'Create sprint'}
        </button>
      </form>
    </Sheet>
  )
}

export const SprintActions = ({ id }: { id: string }) => {
  const { store, open, close } = useUi()
  const { workspace } = useAppState()
  const sprint = findSprint(workspace, id)
  if (!sprint) return null
  const count = listTickets(workspace, id).length
  return (
    <Sheet title={sprint.name} onClose={close}>
      <div className="choices">
        <button
          onClick={() => {
            close()
            open({ type: 'sprint', id })
          }}
        >
          Edit name and dates
        </button>
        {sprint.state === 'planned' && (
          <>
            <button
              className="danger"
              disabled={count > 0}
              onClick={() => {
                close()
                store.commit(`${sprint.name} deleted`, (w, ctx) => deleteSprint(w, id, ctx))
              }}
            >
              Delete sprint
            </button>
            {count > 0 && (
              <p className="muted">
                Move its {count === 1 ? 'ticket' : `${count} tickets`} elsewhere before deleting this
                sprint.
              </p>
            )}
          </>
        )}
      </div>
    </Sheet>
  )
}

export const CloseSprintSheet = ({ id }: { id: string }) => {
  const { store, close } = useUi()
  const { workspace } = useAppState()
  // Deliberately unset on every opening: the destination is a fresh decision.
  const [choice, setChoice] = useState('')
  const sprint = findSprint(workspace, id)
  if (sprint?.state !== 'active') return null
  const { completed, total } = progress(workspace, id)
  const unfinished = total - completed
  const ready = unfinished === 0 || choice !== ''
  return (
    <Sheet title={`Close ${sprint.name}?`} onClose={close}>
      <dl className="totals">
        <div>
          <dt>Completed</dt>
          <dd>{completed}</dd>
        </div>
        <div>
          <dt>Unfinished</dt>
          <dd>{unfinished}</dd>
        </div>
      </dl>
      {unfinished > 0 && (
        <fieldset className="radios">
          <legend>
            Move {unfinished === 1 ? 'the unfinished ticket' : `all ${unfinished} unfinished tickets`}{' '}
            to
          </legend>
          {[
            { value: 'backlog', label: 'Backlog' },
            ...plannedSprints(workspace).map((s) => ({ value: `sprint:${s.id}`, label: s.name })),
          ].map((o) => (
            <label key={o.value}>
              <input
                type="radio"
                name="rollover"
                value={o.value}
                checked={choice === o.value}
                onChange={() => setChoice(o.value)}
              />
              {o.label}
            </label>
          ))}
        </fieldset>
      )}
      <p className="muted">
        Completed tickets are archived with the sprint. No other sprint starts until you start it.
      </p>
      <div className="buttons">
        <button className="secondary" onClick={close}>
          Cancel
        </button>
        <button
          className="primary"
          disabled={!ready}
          onClick={() => {
            const rollover =
              unfinished === 0
                ? undefined
                : choice === 'backlog'
                  ? null
                  : choice.slice('sprint:'.length)
            const ok = store.commit(`${sprint.name} closed`, (w, ctx) =>
              closeSprint(w, id, rollover, ctx),
            )
            if (ok) close()
          }}
        >
          Close sprint
        </button>
      </div>
    </Sheet>
  )
}
