import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { closeTop, laneOf, openApp, titles } from './helpers'

const menu = (page: Page) => page.getByRole('button', { name: 'More', exact: true }).tap()
const exportJson = async (page: Page, name = 'Export workspace') => {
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
  await page.getByRole('button', { name: 'Clear workspace' }).tap()
  expect(await exportJson(page, 'Export current work first')).toBe(exported)
  await page.getByRole('dialog').last().getByRole('button', { name: 'Clear workspace' }).tap()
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
