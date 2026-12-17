import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { card, closeTop, laneOf, openApp, titles } from './helpers'

const menu = (page: Page) => page.getByRole('button', { name: 'More', exact: true }).tap()
const exportJson = async (page: Page, name = 'Export JSON') => {
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name }).last().tap()
  return readFile(await (await download).path(), 'utf8')
}
const importText = (page: Page, text: string) =>
  page
    .getByTestId('import-file')
    .last()
    .setInputFiles({ name: 'mine.json', mimeType: 'application/json', buffer: Buffer.from(text) })

test('JSON round-trips exactly after confirmation', async ({ page }) => {
  await openApp(page)
  await page.getByRole('button', { name: 'Start: Update documentation' }).tap()
  await menu(page)
  const exported = await exportJson(page)
  await page.getByRole('button', { name: 'Start fresh' }).tap()
  expect(await exportJson(page, 'Export current work first')).toBe(exported)
  await page.getByRole('dialog').last().getByRole('button', { name: 'Start fresh' }).tap()
  await expect(page.getByText('No active sprint')).toBeVisible()
  await menu(page)
  await importText(page, exported)
  await page.getByRole('button', { name: 'Cancel' }).tap()
  await importText(page, exported)
  await page.getByRole('button', { name: 'Load workspace' }).tap()
  expect((await titles(laneOf(page, 'in_progress'))).at(-1)).toBe('Update documentation')
  await menu(page)
  expect(await exportJson(page)).toBe(exported)
})

test('malformed files are explained and change nothing', async ({ page }) => {
  await openApp(page)
  await menu(page)
  for (const [text, message] of [
    ['{nope', 'not valid JSON'],
    ['{"schemaVersion":9}', 'schema version 9'],
  ] as const) {
    await importText(page, text)
    await expect(page.getByRole('alert')).toContainText(message)
  }
  await closeTop(page)
  await expect(page.getByText('2 of 8 completed')).toBeVisible()
})

test('unreadable saved data is preserved, not reseeded', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('sprintlane:workspace', '{broken'))
  await page.goto('./')
  await expect(page.getByRole('heading', { name: /couldn’t be opened/ })).toBeVisible()
  expect(await page.evaluate(() => localStorage.getItem('sprintlane:workspace'))).toBe('{broken')
  expect(await exportJson(page, 'Download the stored data')).toBe('{broken')
})

test('a full device store warns and still exports the latest work', async ({ page }) => {
  await openApp(page)
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException('full', 'QuotaExceededError')
    }
  })
  await page.getByRole('button', { name: 'Start: Update documentation' }).tap()
  const warning = page.locator('.view[data-current=true] [role=alert]')
  await expect(warning).toContainText('could not store')
  const download = page.waitForEvent('download')
  await warning.getByRole('button', { name: 'Export JSON' }).tap()
  const text = await readFile(await (await download).path(), 'utf8')
  const doc = JSON.parse(text) as { tickets: { title: string; status: string }[] }
  expect(doc.tickets.find((t) => t.title === 'Update documentation')?.status).toBe('in_progress')
})

test('without Google settings the app works and Save explains itself', async ({ page }) => {
  const external: string[] = []
  page.on('request', (r) => {
    if (!r.url().startsWith('http://localhost') && !r.url().startsWith('blob:')) external.push(r.url())
  })
  await openApp(page)
  await page.getByRole('button', { name: 'Save', exact: true }).tap()
  await expect(page.getByText('Google Drive isn’t set up for this site.')).toBeVisible()
  await expect(page.getByRole('button', { name: /Create file|Choose from Drive/ })).toHaveCount(0)
  await exportJson(page)
  await closeTop(page)
  await expect(page.locator('.view[data-current=true] .where')).toHaveText('On this device')
  expect(external).toEqual([])
})

test('two tabs of one browser stay in step', async ({ page, context }) => {
  await openApp(page)
  const other = await context.newPage()
  await other.goto('./')
  await page.getByRole('button', { name: 'Start: Update documentation' }).tap()
  await expect(laneOf(other, 'in_progress').locator('.card')).toHaveCount(3)
  await expect(card(other, 'Update documentation')).toHaveCount(1)
})

test('the static build loads under its repository subpath', async ({ page, request }) => {
  const missing: string[] = []
  page.on('response', (r) => r.status() >= 400 && missing.push(r.url()))
  await page.goto('./')
  await page.reload()
  await expect(page.getByText('2 of 8 completed')).toBeVisible()
  expect(new URL(page.url()).pathname).toBe('/sprintlane/')
  for (const file of ['app.webmanifest', 'icon.svg', 'icon-180.png', 'icon-512.png']) {
    expect((await request.get(file)).status(), file).toBe(200)
  }
  expect(missing).toEqual([])
})
