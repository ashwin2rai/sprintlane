import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { googleConfig } from './drive/config'
import { googleDrive } from './drive/google'
import { DriveSync } from './drive/sync'
import { AppStore } from './state/store'
import { browserStore, parseRecord, RECORD_KEY } from './storage/local'
import { App } from './ui/App'
import { applyTheme, readTheme } from './ui/theme'
import { trackViewport } from './ui/viewport'
import './ui/styles.css'

applyTheme(readTheme())
trackViewport()

const store = new AppStore(browserStore(() => localStorage))
const sync = new DriveSync(store, googleDrive(googleConfig))

// A returning Drive user will need Google's scripts; nobody else contacts Google.
if (store.get().drive && sync.gateway.configured) {
  sync.gateway.preload().catch(() => undefined)
}

// Keep tabs of the same browser on the same recovery copy.
window.addEventListener('storage', (e) => {
  if (e.key !== RECORD_KEY || !e.newValue) return
  try {
    store.adopt(parseRecord(e.newValue))
  } catch {
    // An unreadable record from another version: keep what this tab has.
  }
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App store={store} sync={sync} />
  </StrictMode>,
)
