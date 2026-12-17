/**
 * Browser-only Google Drive access: Identity Services token flow, Google Picker
 * and Drive API v3, limited to files the user creates or picks (drive.file).
 * The short-lived access token stays in memory and is never stored or logged.
 */
import { DriveError, type DriveGateway, type RemoteFile } from './gateway'

const SCOPE = 'https://www.googleapis.com/auth/drive.file'
const API = 'https://www.googleapis.com/drive/v3/files'
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files'
const FIELDS = 'id,name,trashed,md5Checksum,headRevisionId,version,capabilities(canEdit)'
const TIMEOUT_MS = 30_000

export interface GoogleConfig {
  clientId: string
  apiKey: string
  /** Cloud project number; lets the Picker grant this app access to the chosen file. */
  appId: string
}

// The slices of Google's globals used here.
interface TokenResponse {
  access_token?: string
  expires_in?: number | string
  error?: string
}
interface PickerBuilder {
  addView(view: unknown): PickerBuilder
  setAppId(id: string): PickerBuilder
  setDeveloperKey(key: string): PickerBuilder
  setOAuthToken(token: string): PickerBuilder
  setTitle(title: string): PickerBuilder
  setCallback(fn: (data: PickerData) => void): PickerBuilder
  build(): { setVisible(v: boolean): void; dispose?(): void }
}
interface PickerData {
  action: string
  docs?: { id: string; name: string }[]
}
interface DocsView {
  setMimeTypes(types: string): DocsView
  setMode(mode: unknown): DocsView
}
interface GoogleGlobal {
  accounts: {
    oauth2: {
      initTokenClient(config: {
        client_id: string
        scope: string
        callback: (r: TokenResponse) => void
        error_callback: (e: { type: string }) => void
      }): { requestAccessToken(overrides?: { prompt?: string }): void }
      hasGrantedAllScopes(r: TokenResponse, scope: string): boolean
    }
  }
  picker: {
    PickerBuilder: new () => PickerBuilder
    DocsView: new () => DocsView
    DocsViewMode: { LIST: unknown }
  }
}
declare global {
  interface Window {
    google?: GoogleGlobal
    gapi?: { load(name: string, opts: { callback(): void; onerror(): void }): void }
  }
}

const scripts = new Map<string, Promise<void>>()
const loadScript = (src: string): Promise<void> => {
  const existing = scripts.get(src)
  if (existing) return existing
  const loading = new Promise<void>((resolve, reject) => {
    const el = document.createElement('script')
    el.src = src
    el.async = true
    el.onload = () => resolve()
    el.onerror = () => {
      scripts.delete(src)
      el.remove()
      reject(
        new DriveError('network', 'Could not reach Google. Check your connection and try again.'),
      )
    }
    document.head.append(el)
  })
  scripts.set(src, loading)
  return loading
}
const loadIdentity = () => loadScript('https://accounts.google.com/gsi/client')
const loadPicker = async () => {
  await loadScript('https://apis.google.com/js/api.js')
  await new Promise<void>((resolve, reject) => {
    const onerror = () => reject(new DriveError('network', 'The Google file picker did not load.'))
    if (window.gapi) window.gapi.load('picker', { callback: resolve, onerror })
    else onerror()
  })
}

interface FileResource {
  id: string
  name: string
  trashed?: boolean
  md5Checksum?: string
  headRevisionId?: string
  version?: string
  capabilities?: { canEdit?: boolean }
}

const toRemote = (f: FileResource): RemoteFile => {
  if (f.trashed) throw new DriveError('missing', `“${f.name}” is in the Drive trash.`)
  return {
    id: f.id,
    name: f.name,
    // `version` also moves for invisible changes, so prefer the content checksum.
    revision: f.md5Checksum ?? f.headRevisionId ?? f.version ?? '',
    canEdit: f.capabilities?.canEdit !== false,
  }
}

const errorFor = async (res: Response): Promise<DriveError> => {
  const body = (await res.json().catch(() => null)) as {
    error?: { errors?: { reason?: string }[] }
  } | null
  const reason = body?.error?.errors?.[0]?.reason ?? ''
  if (res.status === 401 || reason === 'insufficientPermissions') {
    return new DriveError('auth', 'Google access has expired. Reconnect to continue.')
  }
  if (res.status === 404 || reason === 'appNotAuthorizedToFile') {
    return new DriveError('missing', 'The connected file was deleted or is no longer accessible.')
  }
  if (reason === 'insufficientFilePermissions') {
    return new DriveError('readonly', 'You do not have permission to change this file.')
  }
  if (reason === 'storageQuotaExceeded') {
    return new DriveError('network', 'Your Google Drive is full.')
  }
  if (reason === 'accessNotConfigured') {
    return new DriveError('network', 'The Drive API is not enabled for this site’s Google project.')
  }
  return new DriveError('network', `Google Drive did not respond as expected (${res.status}).`)
}

export const googleDrive = (config: GoogleConfig): DriveGateway => {
  let token: { value: string; expiresAt: number } | null = null
  const hasSession = () => token !== null && token.expiresAt > Date.now()

  const request = async (url: string, init: RequestInit = {}): Promise<Response> => {
    if (!token || !hasSession()) {
      throw new DriveError('auth', 'Google access has expired. Reconnect to continue.')
    }
    let res: Response
    try {
      res = await fetch(url, {
        ...init,
        cache: 'no-store',
        headers: { ...init.headers, Authorization: `Bearer ${token.value}` },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      })
    } catch {
      throw new DriveError('network', 'Could not reach Google Drive. Your work is safe here.')
    }
    if (res.ok) return res
    const error = await errorFor(res)
    if (error.kind === 'auth') token = null
    throw error
  }
  const file = async (url: string, init?: RequestInit) =>
    toRemote((await (await request(url, init)).json()) as FileResource)

  return {
    configured: Boolean(config.clientId && config.apiKey && config.appId),
    hasSession,
    endSession: () => {
      token = null
    },
    preload: async () => {
      await Promise.all([loadIdentity(), loadPicker()])
    },
    async authorize() {
      if (hasSession()) return
      // Already-loaded scripts keep us inside the tap that browsers require for popups.
      if (!window.google?.accounts) await loadIdentity()
      const oauth2 = window.google?.accounts.oauth2
      if (!oauth2) throw new DriveError('network', 'Google sign-in did not load. Try again.')
      await new Promise<void>((resolve, reject) => {
        const client = oauth2.initTokenClient({
          client_id: config.clientId,
          scope: SCOPE,
          callback: (r) => {
            if (r.error || !r.access_token) {
              reject(new DriveError('auth', 'Google did not grant access to Drive.'))
            } else if (!oauth2.hasGrantedAllScopes(r, SCOPE)) {
              reject(new DriveError('auth', 'Sprintlane needs the Drive permission to save there.'))
            } else {
              const seconds = Number(r.expires_in) || 3600
              token = {
                value: r.access_token,
                expiresAt: Date.now() + Math.max(0, seconds - 60) * 1000,
              }
              resolve()
            }
          },
          error_callback: (e) =>
            reject(
              e.type === 'popup_closed'
                ? new DriveError('cancelled', 'Google sign-in was closed.')
                : new DriveError(
                    'auth',
                    'The Google sign-in window could not open. Allow pop-ups, then try again.',
                  ),
            ),
        })
        client.requestAccessToken({ prompt: '' })
      })
    },
    async pick() {
      await loadPicker()
      const picker = window.google?.picker
      if (!picker || !token) throw new DriveError('auth', 'Connect to Google first.')
      const accessToken = token.value
      return new Promise((resolve) => {
        const view = new picker.DocsView()
          .setMimeTypes('application/json,text/plain,application/octet-stream')
          .setMode(picker.DocsViewMode.LIST)
        const dialog = new picker.PickerBuilder()
          .addView(view)
          .setAppId(config.appId)
          .setDeveloperKey(config.apiKey)
          .setOAuthToken(accessToken)
          .setTitle('Choose a Sprintlane workspace')
          .setCallback((data) => {
            if (data.action !== 'picked' && data.action !== 'cancel') return
            const doc = data.action === 'picked' ? data.docs?.[0] : undefined
            resolve(doc ? { id: doc.id, name: doc.name } : null)
            dialog.dispose?.()
          })
          .build()
        dialog.setVisible(true)
      })
    },
    stat: (id) =>
      file(`${API}/${encodeURIComponent(id)}?fields=${FIELDS}&supportsAllDrives=true`),
    read: async (id) =>
      (
        await request(`${API}/${encodeURIComponent(id)}?alt=media&supportsAllDrives=true`)
      ).text(),
    create: (name, text) => {
      const boundary = `sprintlane-${crypto.getRandomValues(new Uint32Array(4)).join('')}`
      const metadata = JSON.stringify({ name, mimeType: 'application/json' })
      return file(`${UPLOAD}?uploadType=multipart&fields=${FIELDS}`, {
        method: 'POST',
        headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
        body:
          `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n` +
          `--${boundary}\r\nContent-Type: application/json\r\n\r\n${text}\r\n--${boundary}--`,
      })
    },
    update: (id, text) =>
      file(
        `${UPLOAD}/${encodeURIComponent(id)}?uploadType=media&fields=${FIELDS}&supportsAllDrives=true`,
        { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: text },
      ),
  }
}
