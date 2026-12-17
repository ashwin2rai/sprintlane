import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { systemCtx } from './domain/context'
import { AppStore } from './state/store'
import { indexedDbStorage } from './storage/indexeddb'
import { legacyStorage } from './storage/legacy'
import { startUp } from './storage/startup'
import { App } from './ui/App'
import { applyTheme, readTheme } from './ui/theme'
import { trackViewport } from './ui/viewport'
import './ui/styles.css'

applyTheme(readTheme())
trackViewport()

const root = createRoot(document.getElementById('root')!)
// Normally replaced within a few milliseconds; only a slow start fades it in.
root.render(
  <p className="opening" role="status">
    Opening your workspace…
  </p>,
)

const storage = indexedDbStorage({
  factory: () => indexedDB,
  manager: navigator.storage,
  channel: 'BroadcastChannel' in window ? new BroadcastChannel('sprintlane') : undefined,
})
const legacy = legacyStorage(() => localStorage)

void startUp(storage, legacy, systemCtx).then((startup) => {
  const store = new AppStore(storage, legacy, systemCtx, startup)

  // A tab that slept may have missed another tab's save.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void store.checkForNewer()
  })
  // Saving never depends on this. It only warns when something could not be saved.
  window.addEventListener('beforeunload', (e) => {
    if (store.hasUnsavedChanges()) e.preventDefault()
  })

  root.render(
    <StrictMode>
      <App store={store} />
    </StrictMode>,
  )
})
