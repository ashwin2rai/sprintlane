import { createContext, use, useSyncExternalStore } from 'react'
import type { LoadedFile } from '../drive/sync'
import type { DriveSync } from '../drive/sync'
import type { Workspace } from '../domain/types'
import type { AppStore, State } from '../state/store'

export interface Confirmation {
  title: string
  body: string
  action: string
  danger?: boolean
  /** Offer a JSON export first, because current work is about to be replaced. */
  offerExport?: boolean
  onConfirm(): void
}

export type Overlay =
  | { type: 'ticket'; id: string }
  | { type: 'move'; id: string }
  | { type: 'search' }
  | { type: 'menu' }
  | { type: 'trash' }
  | { type: 'load' }
  | { type: 'drive' }
  | { type: 'conflict' }
  | { type: 'sprint'; id: string | null }
  | { type: 'sprintActions'; id: string }
  | { type: 'closeSprint'; id: string }
  | { type: 'confirm'; confirm: Confirmation }

export type Tab = 'active' | 'planning'

export interface Ui {
  store: AppStore
  sync: DriveSync
  open(overlay: Overlay): void
  /** Closes the top overlay. */
  close(): void
  closeAll(): void
  setTab(tab: Tab): void
  confirmLoad(workspace: Workspace, source: string, binding?: LoadedFile['binding']): void
}

export const UiContext = createContext<Ui | null>(null)

export const useUi = (): Ui => {
  const ui = use(UiContext)
  if (!ui) throw new Error('UiContext is missing')
  return ui
}

export const useAppState = (): State => {
  const { store } = useUi()
  return useSyncExternalStore(store.subscribe, store.get)
}
