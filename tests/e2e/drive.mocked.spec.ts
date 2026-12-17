/**
 * MOCKED: the real Google client code runs, but every Google script and API
 * response is intercepted here. This proves request shapes and failure
 * handling, not live Google behaviour.
 */
import { expect, test, type Page, type Route } from '@playwright/test'
import { laneOf, openApp } from './helpers'

test.use({ baseURL: 'http://localhost:4174/sprintlane/' })

const GSI = `window.google = Object.assign(window.google || {}, { accounts: { oauth2: {
  initTokenClient: (c) => ({ requestAccessToken: () => setTimeout(() => {
    window.__auth = (window.__auth || 0) + 1;
    window.__scope = c.scope;
    if (window.__denyAuth) c.error_callback({ type: 'popup_closed' });
    else c.callback({ access_token: 'fake-token', expires_in: 3600, scope: c.scope });
  }, 0) }),
  hasGrantedAllScopes: () => true } } });`
const GAPI = `window.gapi = { load: (_n, o) => {
  class View { setMimeTypes() { return this } setMode() { return this } }
  class Builder {
    addView() { return this } setAppId(v) { window.__appId = v; return this }
    setDeveloperKey() { return this } setOAuthToken() { return this } setTitle() { return this }
    setCallback(f) { this.f = f; return this }
    build() { return { setVisible: () => setTimeout(() => this.f({ action: 'picked', docs: [{ id: 'file-1', name: 'mine.json' }] }), 0) } }
  }
  window.google = Object.assign(window.google || {}, { picker: { PickerBuilder: Builder, DocsView: View, DocsViewMode: { LIST: 1 } } });
  o.callback();
} };`

class MockDrive {
  file: { name: string; text: string; rev: number } | null = null
  uploads = 0
  /** Status for the next API calls, or null to behave. */
  failWith: number | null = null
  beforeUploadReply: (() => Promise<void>) | null = null

  async install(page: Page) {
    const js = (body: string) => (r: Route) =>
      r.fulfill({ contentType: 'text/javascript', body })
    await page.route('https://accounts.google.com/gsi/client', js(GSI))
    await page.route('https://apis.google.com/js/api.js', js(GAPI))
    await page.route('https://www.googleapis.com/**', (r) => this.api(r))
  }
  private meta = () => ({
    id: 'file-1',
    name: this.file!.name,
    trashed: false,
    md5Checksum: `md5-${this.file!.rev}`,
    capabilities: { canEdit: true },
  })
  private async api(route: Route) {
    const req = route.request()
    const url = new URL(req.url())
    const headers = { 'access-control-allow-origin': '*' }
    const json = (body: unknown, status = 200) => route.fulfill({ status, json: body, headers })
    expect(req.headers().authorization).toBe('Bearer fake-token')
    if (this.failWith) return json({ error: { errors: [{ reason: 'x' }] } }, this.failWith)
    if (req.method() === 'POST') {
      expect(url.searchParams.get('uploadType')).toBe('multipart')
      const boundary = /boundary=(.+)$/.exec(req.headers()['content-type']!)![1]!
      const parts = req.postData()!.split(`--${boundary}`)
      const body = (p: string) => p.slice(p.indexOf('\r\n\r\n') + 4, -2)
      const { name } = JSON.parse(body(parts[1]!)) as { name: string }
      this.file = { name, text: body(parts[2]!), rev: 1 }
      this.uploads++
      return json(this.meta())
    }
    if (!this.file) return json({ error: { errors: [{ reason: 'notFound' }] } }, 404)
    if (req.method() === 'PATCH') {
      expect(url.pathname).toBe('/upload/drive/v3/files/file-1')
      this.file = { ...this.file, text: req.postData()!, rev: this.file.rev + 1 }
      this.uploads++
      await this.beforeUploadReply?.()
      return json(this.meta())
    }
    if (url.searchParams.get('alt') === 'media') {
      return route.fulfill({ body: this.file.text, headers })
    }
    return json(this.meta())
  }
  editElsewhere(change: (text: string) => string) {
    this.file = { ...this.file!, text: change(this.file!.text), rev: this.file!.rev + 1 }
  }
}

const save = (page: Page) => page.locator('.view[data-current=true] .save')
const where = (page: Page) => page.locator('.view[data-current=true] .where')
const start = (page: Page, title: string) =>
  page.getByRole('button', { name: `Start: ${title}` }).tap()

const connect = async (page: Page) => {
  const drive = new MockDrive()
  await drive.install(page)
  await openApp(page)
  await save(page).tap()
  await page.getByRole('button', { name: 'Create file from current work' }).tap()
  await expect(save(page)).toHaveText('Saved')
  return drive
}

test('creates a file, saves on tap, and never writes in the background', async ({ page }) => {
  const drive = await connect(page)
  expect(drive.file!.name).toBe('sprintlane-workspace.json')
  expect(await page.evaluate(() => (window as never as { __scope: string }).__scope)).toBe(
    'https://www.googleapis.com/auth/drive.file',
  )
  await expect(where(page)).toHaveText('Saved to Drive')
  await start(page, 'Update documentation')
  await expect(save(page)).toHaveText('Save')
  await expect(where(page)).toContainText('not in Drive yet')
  await page.waitForTimeout(500)
  expect(drive.uploads).toBe(1)
  await save(page).tap()
  await expect(save(page)).toHaveText('Saved')
  expect(drive.uploads).toBe(2)
  const stored = await page.evaluate(() => JSON.stringify({ ...localStorage }))
  expect(stored).not.toContain('fake-token')
  expect(drive.file!.text).not.toMatch(/fake-token|fileId|dirty|sampleBanner/)
})

test('an edit made during upload stays pending', async ({ page }) => {
  const drive = await connect(page)
  await start(page, 'Update documentation')
  let release = () => {}
  drive.beforeUploadReply = () => new Promise((r) => (release = r))
  await save(page).tap()
  await expect(save(page)).toHaveText('Saving…')
  await expect.poll(() => drive.uploads).toBe(2)
  await start(page, 'Review budget proposal')
  release()
  await expect(save(page)).toHaveText('Save')
  await expect(where(page)).toContainText('not in Drive yet')
})

test('failure offers Retry, expiry offers Reconnect, and work stays exportable', async ({
  page,
}) => {
  const drive = await connect(page)
  await start(page, 'Update documentation')
  drive.failWith = 500
  await save(page).tap()
  await expect(save(page)).toHaveText('Retry')
  await expect(laneOf(page, 'in_progress').locator('.card')).toHaveCount(3)
  drive.failWith = 401
  await save(page).tap()
  await expect(save(page)).toHaveText('Reconnect')
  await page.getByRole('button', { name: 'More', exact: true }).tap()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export JSON' }).tap()
  await download
  await page.getByRole('button', { name: 'Close', exact: true }).tap()
  drive.failWith = null
  await save(page).tap()
  await expect(save(page)).toHaveText('Saved')
})

test('a conflict pauses, then a separate copy or a reload resolves it', async ({ page }) => {
  const drive = await connect(page)
  drive.editElsewhere((t) => t.replace('Review budget proposal', 'Changed elsewhere'))
  await start(page, 'Update documentation')
  await save(page).tap()
  const sheet = page.getByRole('dialog')
  await expect(sheet).toContainText('Nothing has been overwritten')
  expect(drive.uploads).toBe(1)
  await sheet.getByRole('button', { name: 'Reload from Drive' }).tap()
  await expect(page.getByText('Replace current workspace?')).toBeVisible()
  await page.getByRole('button', { name: 'Cancel' }).tap()
  await expect(laneOf(page, 'in_progress').locator('.card')).toHaveCount(3)
  await sheet.getByRole('button', { name: 'Reload from Drive' }).tap()
  await page.getByRole('button', { name: 'Load workspace' }).tap()
  await expect(page.getByText('Changed elsewhere')).toBeVisible()
  await expect(save(page)).toHaveText('Saved')

  drive.editElsewhere((t) => t.replace('Changed elsewhere', 'Changed again'))
  await start(page, 'Update documentation')
  await save(page).tap()
  await page.getByRole('button', { name: 'Save a separate copy' }).tap()
  await expect(save(page)).toHaveText('Saved')
  expect(drive.file!.name).toBe('sprintlane-workspace-copy.json')
})

test('a missing file is reported, never recreated', async ({ page }) => {
  const drive = await connect(page)
  await start(page, 'Update documentation')
  drive.file = null
  await save(page).tap()
  await expect(page.getByRole('dialog')).toContainText('deleted or is no longer accessible')
  expect(drive.file).toBeNull()
  expect(drive.uploads).toBe(1)
})

test('returning restores local work first, then refreshes on reconnect', async ({ page }) => {
  const drive = await connect(page)
  drive.editElsewhere((t) => t.replace('Review budget proposal', 'Newer remotely'))
  await page.reload()
  await expect(page.getByText('Review budget proposal')).toBeVisible()
  await expect(save(page)).toHaveText('Reconnect')
  await save(page).tap()
  await expect(page.getByText('Newer remotely')).toBeVisible()
  expect(drive.uploads).toBe(1)
})

test('choosing an existing file loads it after confirmation and uploads nothing', async ({
  page,
}) => {
  const drive = await connect(page)
  await page.getByRole('button', { name: 'More', exact: true }).tap()
  await page.getByRole('button', { name: 'Start fresh' }).tap()
  await page.getByRole('dialog').last().getByRole('button', { name: 'Start fresh' }).tap()
  await expect(save(page)).toHaveText('Save')
  await expect(where(page)).toHaveText('On this device')
  await save(page).tap()
  await page.getByRole('button', { name: 'Choose from Drive' }).tap()
  await expect(page.getByText('contains 14 tickets')).toBeVisible()
  await page.getByRole('button', { name: 'Load workspace' }).tap()
  await expect(page.getByText('2 of 8 completed')).toBeVisible()
  await expect(save(page)).toHaveText('Saved')
  expect(drive.uploads).toBe(1)
  expect(await page.evaluate(() => (window as never as { __appId: string }).__appId)).toBe(
    '000000000000',
  )
})

test('closing the Google window changes nothing', async ({ page }) => {
  const drive = new MockDrive()
  await drive.install(page)
  await page.addInitScript(() => ((window as never as { __denyAuth: boolean }).__denyAuth = true))
  await openApp(page)
  await save(page).tap()
  await page.getByRole('button', { name: 'Create file from current work' }).tap()
  await expect(page.getByText('Google sign-in was closed')).toBeVisible()
  await expect(where(page)).toHaveText('On this device')
  expect(drive.uploads).toBe(0)
})
