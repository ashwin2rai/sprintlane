import { useEffect, useRef, useState } from 'react'
import { purgeTrash, restoreTicket } from '../domain/operations'
import { parseWorkspace } from '../domain/validate'
import { findTicket, locationName } from '../domain/selectors'
import { useAppState, useUi, type Confirmation } from './context'
import { exportWorkspace } from './export'
import { Sheet } from './Sheet'
import { readTheme, saveTheme, type Theme } from './theme'

/** Picks, validates and then asks before replacing anything. */
const ImportButton = ({ label }: { label: string }) => {
  const { confirmLoad } = useUi()
  const input = useRef<HTMLInputElement>(null)
  const [error, setError] = useState<string | null>(null)
  return (
    <>
      <button onClick={() => input.current?.click()}>{label}</button>
      <input
        ref={input}
        type="file"
        accept=".json,application/json"
        hidden
        data-testid="import-file"
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = '' // so the same file can be chosen again
          if (!file) return
          setError(null)
          file
            .text()
            .then((text) => confirmLoad(parseWorkspace(text), file.name))
            .catch((err: unknown) =>
              setError(err instanceof Error ? err.message : 'The file could not be read.'),
            )
        }}
      />
      {error && (
        <p className="field-error" role="alert">
          {error} Your current workspace is unchanged.
        </p>
      )}
    </>
  )
}

const savedWhen = (iso: string): string => {
  const then = new Date(iso)
  const time = then.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
  const day =
    then.toDateString() === new Date().toDateString()
      ? 'Today'
      : then.toLocaleDateString(undefined, { dateStyle: 'medium' })
  return `${day}, ${time}`
}

const SAVE_STATUS = {
  saved: 'Saved locally',
  saving: 'Saving…',
  failed: 'Not saved',
  conflict: 'Changed in another tab',
}

const StorageFacts = () => {
  const { store } = useUi()
  const { save } = useAppState()
  const [persistent, setPersistent] = useState<boolean | null>(null)
  useEffect(() => {
    let current = true
    void store.getStorageStatus().then((s) => current && setPersistent(s.persistent))
    return () => {
      current = false
    }
  }, [store])
  const facts = [
    ['Storage location', 'This device'],
    ['Storage status', SAVE_STATUS[save.phase]],
    ['Last saved', save.lastSavedAt ? savedWhen(save.lastSavedAt) : 'Not yet'],
    ...(persistent === null
      ? []
      : [['Protected from automatic clean-up', persistent ? 'Yes' : 'Not by this browser']]),
  ]
  return (
    <dl className="facts" aria-label="Storage">
      {facts.map(([term, value]) => (
        <div key={term} className="fact">
          <dt>{term}</dt>
          <dd className="fact-value">{value}</dd>
        </div>
      ))}
    </dl>
  )
}

export const MenuSheet = () => {
  const { store, open, close } = useUi()
  const { workspace, undo } = useAppState()
  const [theme, setTheme] = useState<Theme>(readTheme)
  const confirm = (c: Confirmation) => open({ type: 'confirm', confirm: c })
  return (
    <Sheet title="Menu" onClose={close}>
      <div className="choices">
        {undo && (
          <button
            onClick={() => {
              close()
              store.undo()
            }}
          >
            Undo: {undo.label}
          </button>
        )}
        <button onClick={() => open({ type: 'trash' })}>
          Trash <span className="choice-note">{workspace.trash.length}</span>
        </button>
      </div>
      <h3>Appearance</h3>
      <div className="segmented" role="group" aria-label="Appearance">
        {(['system', 'light', 'dark'] as const).map((t) => (
          <button
            key={t}
            aria-pressed={theme === t}
            onClick={() => {
              setTheme(t)
              saveTheme(t)
            }}
          >
            {t[0]?.toUpperCase() + t.slice(1)}
          </button>
        ))}
      </div>
      <h3>Storage and data</h3>
      <StorageFacts />
      <p className="muted small">
        Your workspace is stored in this browser on this device. Export a backup regularly to
        protect against browser data loss or device replacement.
      </p>
      <div className="choices">
        <button onClick={() => exportWorkspace(workspace)}>
          Export workspace <span className="choice-note">JSON backup</span>
        </button>
        <ImportButton label="Import workspace" />
        <button
          onClick={() =>
            confirm({
              title: 'Reset to the demonstration workspace?',
              body: 'This replaces everything on this device with the sample workspace.',
              action: 'Reset workspace',
              danger: true,
              offerExport: true,
              onConfirm: () => void store.resetDemo(),
            })
          }
        >
          Reset demonstration workspace
        </button>
        <button
          className="danger"
          onClick={() =>
            confirm({
              title: 'Clear workspace?',
              body: 'This permanently removes every ticket, sprint and archive on this device and leaves an empty workspace.',
              action: 'Clear workspace',
              danger: true,
              offerExport: true,
              onConfirm: () => void store.clearWorkspace(),
            })
          }
        >
          Clear workspace
        </button>
      </div>
    </Sheet>
  )
}

export const LoadSheet = () => {
  const { close } = useUi()
  return (
    <Sheet title="Load workspace" onClose={close}>
      <div className="choices">
        <ImportButton label="Choose a JSON file" />
      </div>
    </Sheet>
  )
}

export const ConfirmSheet = ({ confirm }: { confirm: Confirmation }) => {
  const { store, close, closeAll } = useUi()
  return (
    <Sheet title={confirm.title} onClose={close}>
      <p>{confirm.body}</p>
      {confirm.offerExport && (
        <button
          className="secondary wide"
          onClick={() => exportWorkspace(store.get().workspace)}
        >
          Export current work first
        </button>
      )}
      <div className="buttons">
        <button className="secondary" onClick={close}>
          Cancel
        </button>
        <button
          className={confirm.danger ? 'primary danger-fill' : 'primary'}
          onClick={() => {
            if (confirm.offerExport) closeAll()
            else close()
            confirm.onConfirm()
          }}
        >
          {confirm.action}
        </button>
      </div>
    </Sheet>
  )
}

export const TrashSheet = () => {
  const { store, open, close } = useUi()
  const { trash } = useAppState().workspace
  const purge = (id: string | 'all', what: string) =>
    open({
      type: 'confirm',
      confirm: {
        title: 'Delete permanently?',
        body: `${what} cannot be recovered afterwards.`,
        action: 'Delete permanently',
        danger: true,
        onConfirm: () =>
          store.commit('Deleted permanently', (w, ctx) => purgeTrash(w, id, ctx), {
            irreversible: true,
          }),
      },
    })
  return (
    <Sheet title="Trash" tall onClose={close}>
      {trash.length === 0 && <p className="muted">Trash is empty.</p>}
      <ul className="trash-list">
        {trash.map(({ ticket, deletedAt }) => (
          <li key={ticket.id}>
            <p className="trash-title">{ticket.title}</p>
            <p className="muted">
              Deleted {new Date(deletedAt).toLocaleDateString(undefined, { dateStyle: 'medium' })}
            </p>
            <div className="trash-actions">
              <button
                className="text-button"
                aria-label={`Restore ${ticket.title}`}
                onClick={() => {
                  const ok = store.commit(
                    'Ticket restored',
                    (w, ctx) => restoreTicket(w, ticket.id, ctx),
                    { quiet: true },
                  )
                  const ws = store.get().workspace
                  const t = findTicket(ws, ticket.id)
                  if (ok && t) store.notify(`Restored to ${locationName(ws, t.sprintId)}`)
                }}
              >
                Restore
              </button>
              <button
                className="text-button danger"
                aria-label={`Delete ${ticket.title} permanently`}
                onClick={() => purge(ticket.id, `“${ticket.title}”`)}
              >
                Delete forever
              </button>
            </div>
          </li>
        ))}
      </ul>
      {trash.length > 1 && (
        <button
          className="secondary wide danger"
          onClick={() => purge('all', `All ${trash.length} tickets in Trash`)}
        >
          Empty trash
        </button>
      )}
    </Sheet>
  )
}
