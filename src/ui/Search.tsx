import { useDeferredValue, useEffect, useRef, useState } from 'react'
import { search } from '../domain/selectors'
import { useAppState, useUi } from './context'
import { Icon } from './icons'

export const Search = () => {
  const { open, close } = useUi()
  const { workspace } = useAppState()
  const [query, setQuery] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const deferred = useDeferredValue(query)
  const groups = search(workspace, deferred)
  useEffect(() => input.current?.focus(), [])
  return (
    <div
      className="search"
      role="dialog"
      aria-modal="true"
      aria-label="Search tickets"
      onKeyDown={(e) => e.key === 'Escape' && !e.nativeEvent.isComposing && close()}
    >
      <form
        className="search-bar"
        role="search"
        onSubmit={(e) => {
          e.preventDefault()
          input.current?.blur() // puts the keyboard away to show results
        }}
      >
        <Icon name="search" />
        <input
          ref={input}
          type="search"
          value={query}
          placeholder="Search all tickets"
          aria-label="Search all tickets"
          enterKeyHint="search"
          autoComplete="off"
          onChange={(e) => setQuery(e.target.value)}
        />
        <button type="button" className="text-button" onClick={close}>
          Close
        </button>
      </form>
      <div className="search-results">
        {groups.map((g) => (
          <section key={g.key} aria-label={g.name}>
            <h2>
              {g.name}
              {g.kind !== 'Backlog' && <span className="pill">{g.kind}</span>}
            </h2>
            <ul className="rows">
              {g.tickets.map((t) => (
                <li key={t.id} className="row">
                  <button
                    className="row-main"
                    onClick={() => open({ type: 'ticket', id: t.id })}
                  >
                    <span>{t.title}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
        {groups.length === 0 && (
          <p className="list-empty" role="status">
            {deferred.trim()
              ? 'No matching tickets'
              : 'Find tickets by title, description, ID or sprint. Archived work is included.'}
          </p>
        )}
      </div>
    </div>
  )
}
