import type { ReactNode } from 'react'
import type { State } from '../state/store'
import { useAppState, useUi } from './context'
import { exportWorkspace } from './export'
import { Icon } from './icons'

const saveLabel = ({ sync, drive, dirty }: State): string => {
  if (sync.phase === 'saving') return 'Saving…'
  if (sync.phase === 'loading') return 'Checking…'
  if (!drive) return 'Save'
  if (sync.problem === 'auth') return 'Reconnect'
  if (sync.problem) return 'Retry'
  if (dirty) return 'Save'
  return sync.session ? 'Saved' : 'Reconnect'
}

const locationLabel = ({ storageFailed, drive, dirty }: State): string => {
  if (storageFailed) return 'Not saved on this device'
  if (!drive) return 'On this device'
  return dirty ? 'On this device · not in Drive yet' : 'Saved to Drive'
}

export const useSave = () => {
  const { store, sync, open } = useUi()
  return async () => {
    if (!store.get().drive || !sync.gateway.configured) return open({ type: 'drive' })
    const result = await sync.sync()
    if (result === 'refreshed') store.notify('Loaded the newer version from Drive')
    if (result === 'current') store.notify('Already up to date with Drive')
    const { problem, message } = store.get().sync
    if (problem === 'conflict') open({ type: 'conflict' })
    else if (problem === 'missing') open({ type: 'drive' })
    else if (problem && message) store.notify(message)
  }
}

export const Header = ({ title, children }: { title: string; children?: ReactNode }) => {
  const { store, open } = useUi()
  const state = useAppState()
  const save = useSave()
  const label = saveLabel(state)
  return (
    <header className="header">
      <div className="header-row">
        <h1>{title}</h1>
        <button className="icon-button" aria-label="Search" onClick={() => open({ type: 'search' })}>
          <Icon name="search" size={24} />
        </button>
        <button
          className={`save${label === 'Saved' ? ' saved' : ''}${label === 'Retry' || label === 'Reconnect' ? ' attention' : ''}`}
          disabled={state.sync.phase !== 'idle'}
          onClick={() => void save()}
        >
          {label}
        </button>
        <button className="icon-button" aria-label="More" onClick={() => open({ type: 'menu' })}>
          <Icon name="more" size={24} />
        </button>
      </div>
      <div className="header-sub">
        {children}
        <span className={`where${state.storageFailed ? ' warn' : ''}`}>{locationLabel(state)}</span>
      </div>
      {state.storageFailed && (
        <div className="banner warning" role="alert">
          <p>
            This browser could not store your latest changes. Export a copy now so nothing is lost.
          </p>
          <div className="banner-actions">
            <button onClick={() => exportWorkspace(store.get().workspace)}>Export JSON</button>
          </div>
        </div>
      )}
      {state.sampleBanner && (
        <div className="banner" role="region" aria-label="Sample workspace">
          <p>You’re exploring a sample workspace</p>
          <div className="banner-actions">
            <button
              onClick={() =>
                open({
                  type: 'confirm',
                  confirm: {
                    title: 'Start fresh?',
                    body: 'This replaces the sample with an empty workspace on this device.',
                    action: 'Start fresh',
                    offerExport: true,
                    onConfirm: () => store.startFresh(),
                  },
                })
              }
            >
              Start fresh
            </button>
            <button onClick={() => open({ type: 'load' })}>Load workspace</button>
            <button onClick={() => store.dismissBanner()}>Dismiss</button>
          </div>
        </div>
      )}
    </header>
  )
}
