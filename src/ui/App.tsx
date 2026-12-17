import { useEffect, useMemo, useState } from 'react'
import type { AppStore, State, Toast } from '../state/store'
import { Board } from './Board'
import { UiContext, useAppState, useUi, type Overlay, type Tab, type Ui } from './context'
import { downloadText } from './export'
import { Icon } from './icons'
import {
  ConfirmSheet,
  LoadSheet,
  MenuSheet,
  TrashSheet,
} from './MenuSheets'
import { Planning } from './Planning'
import { Search } from './Search'
import { CloseSprintSheet, SprintActions, SprintSheet } from './SprintSheets'
import { MoveSheet, TicketSheet } from './TicketSheet'

interface Layer {
  key: number
  overlay: Overlay
  /** Focus goes back here when the layer closes. */
  opener: Element | null
}

const OverlayView = ({ overlay }: { overlay: Overlay }) => {
  switch (overlay.type) {
    case 'ticket':
      return <TicketSheet id={overlay.id} />
    case 'move':
      return <MoveSheet id={overlay.id} />
    case 'search':
      return <Search />
    case 'menu':
      return <MenuSheet />
    case 'trash':
      return <TrashSheet />
    case 'load':
      return <LoadSheet />
    case 'sprint':
      return <SprintSheet id={overlay.id} />
    case 'sprintActions':
      return <SprintActions id={overlay.id} />
    case 'closeSprint':
      return <CloseSprintSheet id={overlay.id} />
    case 'confirm':
      return <ConfirmSheet confirm={overlay.confirm} />
  }
}

const LayerView = ({ layer, covered }: { layer: Layer; covered: boolean }) => {
  const { opener } = layer
  useEffect(
    () => () => {
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true })
    },
    [opener],
  )
  return (
    <div className="layer" inert={covered}>
      <OverlayView overlay={layer.overlay} />
    </div>
  )
}

const ToastView = ({ toast }: { toast: Toast }) => {
  const { store } = useUi()
  useEffect(() => {
    const timer = setTimeout(() => store.dismissToast(toast.id), toast.undo ? 7000 : 5000)
    return () => clearTimeout(timer)
  }, [store, toast])
  return (
    <div className="toast">
      <span>{toast.message}</span>
      {toast.undo && <button onClick={() => store.undo()}>Undo</button>}
    </div>
  )
}

/** Saved data exists but cannot be read. Never overwrite it without being told to. */
const Recovery = ({ reason, raw, corrupt }: NonNullable<State['unreadable']>) => {
  const { store, open } = useUi()
  return (
    <div className="empty recovery">
      <h1>Your saved workspace couldn’t be opened</h1>
      <p>{reason}</p>
      <p>Nothing has been changed or deleted.</p>
      <button className="primary" onClick={() => location.reload()}>
        Try again
      </button>
      {raw !== null && (
        <button
          className="secondary"
          onClick={() => downloadText(raw, 'sprintlane-recovery.json')}
        >
          Download the stored data
        </button>
      )}
      <button className="secondary" onClick={() => open({ type: 'load' })}>
        Load workspace
      </button>
      <button
        className="secondary"
        onClick={() =>
          open({
            type: 'confirm',
            confirm: {
              title: 'Start fresh?',
              body: corrupt
                ? 'This overwrites the unreadable data on this device. Download it first if you may need it.'
                : 'This opens an empty workspace. Changes may not be saved while storage is unavailable.',
              action: 'Start fresh',
              danger: true,
              onConfirm: () => void store.clearWorkspace(),
            },
          })
        }
      >
        Start fresh
      </button>
    </div>
  )
}

const Shell = ({ tab, layers }: { tab: Tab; layers: Layer[] }) => {
  const { setTab } = useUi()
  const { unreadable, toast, generation } = useAppState()
  return (
    <>
      <div className="app" inert={layers.length > 0}>
        {unreadable ? (
          <Recovery {...unreadable} />
        ) : (
          <>
            {/* Both tabs stay mounted so scroll positions and drafts survive. */}
            <main key={generation} className="views">
              <div className="view" data-current={tab === 'active'} inert={tab !== 'active'}>
                <Board />
              </div>
              <div className="view" data-current={tab === 'planning'} inert={tab !== 'planning'}>
                <Planning />
              </div>
            </main>
            <nav className="tabs" aria-label="Main">
              <button
                aria-current={tab === 'active' ? 'page' : undefined}
                onClick={() => setTab('active')}
              >
                <Icon name="board" size={26} />
                Active Sprint
              </button>
              <button
                aria-current={tab === 'planning' ? 'page' : undefined}
                onClick={() => setTab('planning')}
              >
                <Icon name="list" size={26} />
                Planning
              </button>
            </nav>
          </>
        )}
      </div>
      {layers.map((layer, i) => (
        <LayerView key={layer.key} layer={layer} covered={i < layers.length - 1} />
      ))}
      <div className="toasts" role="status">
        {toast && <ToastView key={toast.id} toast={toast} />}
      </div>
    </>
  )
}

let nextKey = 0

export const App = ({ store }: { store: AppStore }) => {
  const [tab, setTab] = useState<Tab>('active')
  const [layers, setLayers] = useState<Layer[]>([])
  const ui = useMemo<Ui>(() => {
    const open = (overlay: Overlay) => {
      const layer = { key: nextKey++, overlay, opener: document.activeElement }
      setLayers((l) => [...l, layer])
    }
    return {
      store,
      open,
      close: () => setLayers((l) => l.slice(0, -1)),
      closeAll: () => setLayers([]),
      setTab,
      confirmLoad: (workspace, source) => {
        const n = workspace.tickets.length
        open({
          type: 'confirm',
          confirm: {
            title: 'Replace current workspace?',
            body: `“${source}” is valid and contains ${n} ${n === 1 ? 'ticket' : 'tickets'}. Loading it replaces everything on this device.`,
            action: 'Load workspace',
            danger: true,
            offerExport: true,
            onConfirm: () => void store.importWorkspace(workspace, source),
          },
        })
      },
    }
  }, [store])
  return (
    <UiContext value={ui}>
      <Shell tab={tab} layers={layers} />
    </UiContext>
  )
}
