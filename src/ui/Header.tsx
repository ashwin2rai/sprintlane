import type { ReactNode } from 'react'
import { useAppState, useUi } from './context'
import { exportWorkspace } from './export'
import { BrandMark, Icon } from './icons'

/** Appears only when changes are not safely stored. */
const StorageWarning = () => {
  const { store, open } = useUi()
  const { save, workspace } = useAppState()
  if (!save.message) return null
  const exportButton = <button onClick={() => exportWorkspace(workspace)}>Export JSON</button>
  if (save.phase === 'conflict') {
    return (
      <div className="banner warning" role="alert">
        <p>{save.message} Your latest changes here are not saved yet.</p>
        <div className="banner-actions">
          <button
            onClick={() =>
              open({
                type: 'confirm',
                confirm: {
                  title: 'Use the other tab’s version?',
                  body: 'This replaces what you see here, including the changes that are not saved.',
                  action: 'Use other version',
                  danger: true,
                  offerExport: true,
                  onConfirm: () => void store.useOtherTab(),
                },
              })
            }
          >
            Use other version
          </button>
          <button
            onClick={() =>
              open({
                type: 'confirm',
                confirm: {
                  title: 'Keep this version?',
                  body: 'This overwrites the changes saved by the other tab.',
                  action: 'Keep this version',
                  danger: true,
                  onConfirm: () => store.keepThisTab(),
                },
              })
            }
          >
            Keep this version
          </button>
          {exportButton}
        </div>
      </div>
    )
  }
  return (
    <div className="banner warning" role="alert">
      <p>{save.message} Your work is still open here, but could be lost if you close this page.</p>
      <div className="banner-actions">
        <button disabled={save.phase === 'saving'} onClick={store.retrySave}>
          Retry
        </button>
        {exportButton}
      </div>
    </div>
  )
}

export const Header = ({ title, children }: { title: string; children?: ReactNode }) => {
  const { store, open } = useUi()
  const state = useAppState()
  return (
    <header className="header">
      <div className="header-row">
        <BrandMark />
        <h1>{title}</h1>
        <button className="icon-button" aria-label="Search" onClick={() => open({ type: 'search' })}>
          <Icon name="search" size={24} />
        </button>
        <button className="icon-button" aria-label="More" onClick={() => open({ type: 'menu' })}>
          <Icon name="more" size={24} />
        </button>
      </div>
      {children && <div className="header-sub">{children}</div>}
      <StorageWarning />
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
                    onConfirm: () => void store.clearWorkspace(),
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
