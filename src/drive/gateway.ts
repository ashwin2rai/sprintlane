/** What the app needs from Google Drive. `google.ts` is the only real implementation. */
export interface RemoteFile {
  id: string
  name: string
  /** Changes whenever the file's content changes. */
  revision: string
  canEdit: boolean
}

export type DriveErrorKind =
  | 'auth' // no session, expired or refused: reconnect
  | 'cancelled' // the user closed Google's window
  | 'missing' // deleted, trashed or no longer shared with the app
  | 'readonly'
  | 'network' // anything worth retrying

export class DriveError extends Error {
  override name = 'DriveError'
  constructor(
    readonly kind: DriveErrorKind,
    message: string,
  ) {
    super(message)
  }
}

export interface DriveGateway {
  /** False when the site was built without Google settings. */
  readonly configured: boolean
  /** Loads Google's scripts ahead of the tap that opens its popup. */
  preload(): Promise<void>
  /** Resolves with a live session, asking the user when needed. Call from a tap. */
  authorize(): Promise<void>
  hasSession(): boolean
  endSession(): void
  /** Lets the user choose a file. Resolves null when dismissed. */
  pick(): Promise<{ id: string; name: string } | null>
  stat(id: string): Promise<RemoteFile>
  read(id: string): Promise<string>
  create(name: string, text: string): Promise<RemoteFile>
  update(id: string, text: string): Promise<RemoteFile>
}
