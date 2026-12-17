import { useEffect, useRef, useState } from 'react'
import { purgeTrash, restoreTicket } from '../domain/operations'
import { parseWorkspace } from '../domain/validate'
import { findTicket, locationName } from '../domain/selectors'
import { useAppState, useUi, type Confirmation } from './context'
import { exportWorkspace } from './export'
import { useSave } from './Header'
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

export const MenuSheet = () => {
  const { store, sync, open, close } = useUi()
  const { workspace, undo, drive } = useAppState()
  const [theme, setTheme] = useState<Theme>(readTheme)
  const confirm = (c: Confirmation) => open({ type: 'confirm', confirm: c })
  return (
    <Sheet title="Menu" onClose={close}>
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
      <h3>Workspace</h3>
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
        <button onClick={() => exportWorkspace(workspace)}>Export JSON</button>
        <ImportButton label="Import JSON" />
        <button onClick={() => open({ type: 'drive' })}>
          Google Drive
          <span className="choice-note">
            {drive ? drive.fileName : sync.gateway.configured ? 'Not connected' : 'Not set up'}
          </span>
        </button>
      </div>
      <h3>Start over</h3>
      <div className="choices">
        <button
          onClick={() =>
            confirm({
              title: 'Start fresh?',
              body: 'This replaces everything on this device with an empty workspace. Files already in Drive are not touched, and Drive is disconnected.',
              action: 'Start fresh',
              danger: true,
              offerExport: true,
              onConfirm: () => store.startFresh(),
            })
          }
        >
          Start fresh
        </button>
        <button
          onClick={() =>
            confirm({
              title: 'Reset to the demo?',
              body: 'This replaces everything on this device with the sample workspace. Files already in Drive are not touched, and Drive is disconnected.',
              action: 'Reset demo',
              danger: true,
              offerExport: true,
              onConfirm: () => store.resetDemo(),
            })
          }
        >
          Reset demo
        </button>
      </div>
    </Sheet>
  )
}

export const LoadSheet = () => {
  const { open, close } = useUi()
  return (
    <Sheet title="Load workspace" onClose={close}>
      <div className="choices">
        <ImportButton label="From a JSON file" />
        <button onClick={() => open({ type: 'drive' })}>From Google Drive</button>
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

const DEFAULT_FILE = 'sprintlane-workspace.json'

const FileName = ({ value, onChange }: { value: string; onChange(v: string): void }) => (
  <label className="form">
    File name
    <input value={value} onChange={(e) => onChange(e.target.value)} autoComplete="off" />
  </label>
)
const withExtension = (name: string) => {
  const n = name.trim()
  return /\.json$/i.test(n) ? n : `${n}.json`
}

export const DriveSheet = () => {
  const { store, sync, close, confirmLoad } = useUi()
  const { workspace, drive, dirty, sync: state } = useAppState()
  const save = useSave()
  const [name, setName] = useState(DEFAULT_FILE)
  const { configured } = sync.gateway
  const busy = state.phase !== 'idle'

  useEffect(() => {
    // Ready before the tap. Failures are reported when the user actually connects.
    if (configured) sync.gateway.preload().catch(() => undefined)
  }, [configured, sync])

  const create = async () => {
    if (await sync.createFile(withExtension(name))) {
      close()
      store.notify(`Saved to ${withExtension(name)} in Drive`)
    }
  }
  const choose = async () => {
    const file = await sync.chooseFile()
    if (file) confirmLoad(file.workspace, file.binding.fileName, file.binding)
  }

  return (
    <Sheet title={drive ? 'Google Drive' : 'Save your workspace'} onClose={close}>
      {!configured ? (
        <div className="note">
          <strong>Google Drive isn’t set up for this site.</strong>
          <p>
            Your work is kept on this device. Export a JSON file for a copy you control. The site
            owner can enable Drive by following the README.
          </p>
        </div>
      ) : (
        <>
          {drive ? (
            <p>
              Connected to <strong>{drive.fileName}</strong>.{' '}
              {dirty ? 'You have changes that are not in Drive yet.' : 'Everything is in Drive.'}
            </p>
          ) : (
            <p className="muted">
              Work is on this device only. Connect a private Drive file to save there when you tap
              Save. Sprintlane can only open files it creates or you choose.
            </p>
          )}
          {state.message && (
            <p className="field-error" role="alert">
              {state.message} Your work is still on this device.
            </p>
          )}
          {drive && (
            <button
              className="primary wide"
              disabled={busy}
              onClick={() => {
                close()
                void save()
              }}
            >
              {state.session ? (dirty ? 'Save now' : 'Check for changes') : 'Reconnect'}
            </button>
          )}
          <h3>{drive ? 'Save to a new file' : 'Create a new file'}</h3>
          <FileName value={name} onChange={setName} />
          <button
            className={drive ? 'secondary wide' : 'primary wide'}
            disabled={busy || !name.trim()}
            onClick={() => void create()}
          >
            {state.phase === 'saving' ? 'Saving…' : 'Create file from current work'}
          </button>
          <h3>Open an existing file</h3>
          <button className="secondary wide" disabled={busy} onClick={() => void choose()}>
            Choose from Drive
          </button>
        </>
      )}
      <h3>On this device</h3>
      <button className="secondary wide" onClick={() => exportWorkspace(workspace)}>
        Export JSON
      </button>
      {drive && (
        <button
          className="secondary wide"
          disabled={busy}
          onClick={() => {
            sync.disconnect()
            close()
            store.notify('Drive disconnected. Your work stays on this device.')
          }}
        >
          Disconnect Drive
        </button>
      )}
    </Sheet>
  )
}

export const ConflictSheet = () => {
  const { store, sync, close, confirmLoad } = useUi()
  const { workspace, drive, sync: state } = useAppState()
  const [name, setName] = useState(() =>
    (drive?.fileName ?? DEFAULT_FILE).replace(/(\.json)?$/i, '-copy.json'),
  )
  const busy = state.phase !== 'idle'
  return (
    <Sheet title="The Drive file has changed" onClose={close}>
      <p>
        <strong>{drive?.fileName}</strong> was changed elsewhere since this device last loaded or
        saved it. Nothing has been overwritten.
      </p>
      {state.message && state.problem !== 'conflict' && (
        <p className="field-error" role="alert">
          {state.message}
        </p>
      )}
      <button className="secondary wide" onClick={() => exportWorkspace(workspace)}>
        Export local work
      </button>
      <button
        className="secondary wide"
        disabled={busy}
        onClick={() =>
          void sync.fetchConnected().then((file) => {
            if (file) confirmLoad(file.workspace, file.binding.fileName, file.binding)
          })
        }
      >
        Reload from Drive
      </button>
      <h3>Keep local work in a separate file</h3>
      <FileName value={name} onChange={setName} />
      <button
        className="primary wide"
        disabled={busy || !name.trim()}
        onClick={() =>
          void sync.createFile(withExtension(name)).then((ok) => {
            if (!ok) return
            close()
            store.notify(`Saved to ${withExtension(name)} in Drive`)
          })
        }
      >
        Save a separate copy
      </button>
    </Sheet>
  )
}
