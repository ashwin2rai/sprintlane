import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { demoWorkspace } from '../../src/data/demo'
import type { Workspace } from '../../src/domain/types'
import { addTickets, card, closeTop, laneOf, openApp, section, tab, titles } from './helpers'

const menu = (page: Page) => page.getByRole('button', { name: 'More', exact: true }).tap()
const warning = (page: Page) => page.locator('.view[data-current=true] .banner.warning')

const stored = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<{ workspace: Workspace; revision: number } | undefined>((resolve, reject) => {
        const open = indexedDB.open('sprintlane')
        open.onerror = () => reject(open.error)
        open.onsuccess = () => {
          const get = open.result.transaction('workspaces').objectStore('workspaces').get('primary')
          get.onsuccess = () => {
            open.result.close()
            resolve(get.result)
          }
        }
      }),
  )
/** Makes every write fail like a full disk until `restore` is called. */
const fillDisk = (page: Page) =>
  page.evaluate(() => {
    const w = window as never as { restore(): void }
    const put = IDBObjectStore.prototype.put
    w.restore = () => (IDBObjectStore.prototype.put = put)
    IDBObjectStore.prototype.put = () => {
      throw new DOMException('full', 'QuotaExceededError')
    }
  })

/** A workspace as the previous release stored it, seeded before the app first runs. */
const seedLegacy = async (page: Page, value: string) => {
  await page.route('**/seed', (r) => r.fulfill({ contentType: 'text/html', body: 'seed' }))
  await page.goto('./seed')
  await page.evaluate((v) => localStorage.setItem('sprintlane:workspace', v), value)
}
const legacyWorkspace = () => {
  let n = 0
  const w = demoWorkspace({
    now: () => '2026-12-01T10:00:00.000Z',
    newId: (p) => `${p}-OLD${++n}`,
  })
  w.tickets[0]!.title = 'From the old release'
  return w
}

test('every kind of change survives a refresh with no Save button', async ({ page }) => {
  await openApp(page)
  await expect(page.getByRole('button', { name: /^(Save|Sync|Reconnect)/ })).toHaveCount(0)
  const input = await addTickets(page, 'To Do', ['Fresh ticket'])
  await page.reload()
  await expect(card(page, 'Fresh ticket')).toBeVisible()
  await expect(input).toHaveCount(0)

  await card(page, 'Fresh ticket').locator('.card-body').tap()
  await page.getByRole('button', { name: 'Move to top' }).tap()
  await page.getByRole('button', { name: 'Edit description' }).tap()
  await page.getByLabel('Description in Markdown').fill('- [ ] first\n- [ ] second')
  await page.getByRole('button', { name: 'Done', exact: true }).tap()
  await page.getByRole('checkbox', { name: 'second' }).tap()
  await page.reload()
  expect((await titles(laneOf(page, 'todo')))[0]).toBe('Fresh ticket')
  await expect(card(page, 'Fresh ticket').locator('.card-count')).toHaveText('1/2')

  await page.getByRole('button', { name: 'Start: Fresh ticket' }).tap()
  await page.reload()
  expect((await titles(laneOf(page, 'in_progress'))).at(-1)).toBe('Fresh ticket')

  await card(page, 'Update documentation').locator('.card-body').tap()
  await page.getByRole('button', { name: 'Ticket actions' }).tap()
  await page.getByRole('button', { name: 'Delete ticket' }).tap()
  await tab(page, 'Planning').tap()
  await page.getByRole('button', { name: 'Close Sprint 01' }).tap()
  await page.getByRole('radio', { name: 'Sprint 02' }).check()
  await page.getByRole('button', { name: 'Close sprint', exact: true }).tap()
  await page.reload()
  await expect(page.getByText('No active sprint')).toBeVisible()
  await tab(page, 'Planning').tap()
  await expect(section(page, 'Sprint 02').locator('.row')).toHaveCount(9)
  await section(page, 'Archive').locator('.section-toggle').first().tap()
  await expect(section(page, 'Archive')).toContainText('Closed with 2 of 8 completed')
  await section(page, 'Archive').getByRole('button', { name: /^Sprint 01/ }).tap()
  await page.getByRole('button', { name: /^Schedule kickoff meeting/ }).tap()
  await expect(page.getByText('Archived in')).toBeVisible()
  await closeTop(page)
  await menu(page)
  await page.getByRole('button', { name: /^Trash/ }).tap()
  await expect(page.getByRole('button', { name: 'Restore Update documentation' })).toBeVisible()
})

test('text is saved while typing, and undone as one edit', async ({ page }) => {
  await openApp(page)
  await card(page, 'Review budget').locator('.card-body').tap()
  await page.getByRole('button', { name: 'Edit description' }).tap()
  const field = page.getByLabel('Description in Markdown')
  const saved = async () =>
    (await stored(page))!.workspace.tickets.find((t) => t.title === 'Review budget proposal')!
      .description
  await field.pressSequentially('First part ')
  await expect.poll(saved).toBe('First part ')
  await field.pressSequentially('and second')
  await expect.poll(saved).toBe('First part and second')
  await expect(field).toHaveValue('First part and second')
  await closeTop(page)
  await page.getByRole('button', { name: 'Undo' }).tap()
  await expect.poll(saved).toBe('')
})

test('a drag is stored once, on drop', async ({ page }) => {
  await openApp(page)
  await expect.poll(async () => (await stored(page))?.revision).toBe(2)
  const from = (await card(page, 'Prepare weekly').boundingBox())!
  const to = (await card(page, 'Review budget').boundingBox())!
  await page.mouse.move(from.x + 40, from.y + 20)
  await page.mouse.down()
  await page.mouse.move(from.x + 40, to.y + 20, { steps: 20 })
  expect((await stored(page))!.revision).toBe(2)
  await page.mouse.up()
  await expect.poll(async () => (await stored(page))!.revision).toBe(3)
  const order = await titles(laneOf(page, 'todo'))
  expect(order[0]).not.toBe('Prepare weekly presentation')
  await page.reload()
  expect(await titles(laneOf(page, 'todo'))).toEqual(order)
})

test('a burst of changes followed by an instant refresh loses nothing', async ({ page }) => {
  await openApp(page)
  const names = Array.from({ length: 15 }, (_, i) => `Burst ${i + 1}`)
  await addTickets(page, 'To Do', names)
  await page.reload()
  expect((await titles(laneOf(page, 'todo'))).slice(4)).toEqual(names)
})

test('changes made in the same instant as a reload are kept', async ({ page }) => {
  await openApp(page)
  for (let round = 0; round < 4; round++) {
    const reloaded = page.waitForEvent('load')
    await page.evaluate(() => {
      for (const b of [...document.querySelectorAll<HTMLElement>('[aria-label^="Start: "]')]) {
        b.click()
      }
      location.reload()
    })
    await reloaded
    await expect(laneOf(page, 'in_progress').locator('.card')).toHaveCount(6)
    const back = page.waitForEvent('load')
    await page.evaluate(() => {
      const all = [...document.querySelectorAll<HTMLElement>('[aria-label^="Return to To Do: "]')]
      for (const b of all.slice(2)) b.click()
      location.reload()
    })
    await back
    await expect(laneOf(page, 'in_progress').locator('.card')).toHaveCount(2)
  }
  await expect.poll(() => page.evaluate(() => localStorage.getItem('sprintlane:unsaved'))).toBeNull()
})

test('the menu reports local storage and offers backup controls', async ({ page }) => {
  await openApp(page)
  await menu(page)
  const sheet = page.getByRole('dialog')
  await expect(sheet).toContainText('Saved locally')
  await expect(sheet).toContainText('This device')
  await expect(sheet).toContainText(/Last savedToday, \d/)
  await expect(sheet).toContainText('Export a backup regularly')
  await expect(sheet.getByText(/Drive|Google/)).toHaveCount(0)
  const download = page.waitForEvent('download')
  await sheet.getByRole('button', { name: 'Export workspace' }).tap()
  expect((await download).suggestedFilename()).toMatch(/^sprintlane-backup-\d{4}-\d\d-\d\d\.json$/)
})

test('a failed save warns, exports the latest work, and can be retried', async ({ page }) => {
  await openApp(page)
  await fillDisk(page)
  await page.getByRole('button', { name: 'Start: Update documentation' }).tap()
  await expect(warning(page)).toContainText('run out of storage space')
  const download = page.waitForEvent('download')
  await warning(page).getByRole('button', { name: 'Export JSON' }).tap()
  const doc = JSON.parse(await readFile(await (await download).path(), 'utf8')) as Workspace
  expect(doc.tickets.find((t) => t.title === 'Update documentation')?.status).toBe('in_progress')
  await warning(page).getByRole('button', { name: 'Retry' }).tap()
  await expect(warning(page)).toBeVisible()
  await page.evaluate(() => (window as never as { restore(): void }).restore())
  await warning(page).getByRole('button', { name: 'Retry' }).tap()
  await expect(warning(page)).toHaveCount(0)
  await page.reload()
  await expect(laneOf(page, 'in_progress').locator('.card')).toHaveCount(3)
})

test('an import that cannot be stored leaves the workspace alone', async ({ page }) => {
  await openApp(page)
  await menu(page)
  await page.getByTestId('import-file').setInputFiles({
    name: 'other.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(legacyWorkspace())),
  })
  await fillDisk(page)
  await page.getByRole('button', { name: 'Load workspace' }).tap()
  await expect(page.getByText('Your current workspace is unchanged')).toBeVisible()
  await expect(card(page, 'Prepare weekly presentation')).toBeVisible()
  await expect(card(page, 'From the old release')).toHaveCount(0)
})

test('moves a workspace from the previous release', async ({ page }) => {
  const workspace = legacyWorkspace()
  await seedLegacy(
    page,
    JSON.stringify({ workspace, drive: { fileId: 'x', revision: 'y' }, dirty: true }),
  )
  await page.goto('./')
  await expect(card(page, 'From the old release')).toBeVisible()
  await expect(page.getByText('Google Drive is no longer used')).toBeVisible()
  await expect(page.getByText('exploring a sample')).toHaveCount(0)
  expect((await stored(page))!.workspace).toEqual(workspace)
  expect(await page.evaluate(() => localStorage.getItem('sprintlane:workspace'))).toBeNull()
  await page.reload()
  await expect(card(page, 'From the old release')).toBeVisible()
})

test('unreadable data is kept and offered for download, not reseeded', async ({ page }) => {
  await seedLegacy(page, '{broken')
  await page.goto('./')
  await expect(page.getByRole('heading', { name: /couldn’t be opened/ })).toBeVisible()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download the stored data' }).tap()
  expect(await readFile(await (await download).path(), 'utf8')).toBe('{broken')
  expect(await page.evaluate(() => localStorage.getItem('sprintlane:workspace'))).toBe('{broken')
})

test('blocked storage is explained instead of showing sample data', async ({ page }) => {
  await page.addInitScript(() => {
    IDBFactory.prototype.open = () => {
      throw new DOMException('blocked', 'SecurityError')
    }
  })
  await page.goto('./')
  await expect(page.getByText('blocking local storage')).toBeVisible()
  await expect(page.getByText('Prepare weekly presentation')).toHaveCount(0)
})

test('sample data never flashes before the real workspace', async ({ page }) => {
  await openApp(page)
  await page.getByRole('button', { name: 'Start: Update documentation' }).tap()
  await page.addInitScript(() => {
    const w = window as never as { seen: string[] }
    w.seen = []
    new MutationObserver(() => {
      const text = document.querySelector('.header-sub')?.textContent
      const n = document.querySelectorAll('[data-lane=in_progress] .card').length
      if (text) w.seen.push(`${text}/${n}`)
    }).observe(document, { childList: true, subtree: true })
  })
  await page.reload()
  await expect(laneOf(page, 'in_progress').locator('.card')).toHaveCount(3)
  const seen = await page.evaluate(() => (window as never as { seen: string[] }).seen)
  expect(new Set(seen)).toEqual(new Set(['2 of 8 completed/3']))
})

test('tabs follow each other, and a clash asks instead of overwriting', async ({
  page,
  context,
}) => {
  await openApp(page)
  const other = await context.newPage()
  await other.goto('./')
  await page.getByRole('button', { name: 'Start: Update documentation' }).tap()
  await expect(laneOf(other, 'in_progress').locator('.card')).toHaveCount(3)

  // This tab has unsaved work when the other one saves.
  await fillDisk(page)
  await page.getByRole('button', { name: 'Start: Review budget proposal' }).tap()
  await expect(warning(page)).toBeVisible()
  await other.getByRole('button', { name: 'Start: Organize project files' }).tap()
  await expect.poll(async () => (await stored(other))!.revision).toBe(4)
  await page.evaluate(() => (window as never as { restore(): void }).restore())
  await warning(page).getByRole('button', { name: 'Retry' }).tap()
  await expect(warning(page)).toContainText('changed in another tab')
  await warning(page).getByRole('button', { name: 'Use other version' }).tap()
  await page.getByRole('dialog').getByRole('button', { name: 'Use other version' }).tap()
  await expect(warning(page)).toHaveCount(0)
  await expect(laneOf(page, 'in_progress').locator('.card')).toHaveCount(4)
  await expect(laneOf(page, 'todo').locator('.card', { hasText: 'Review budget' })).toHaveCount(1)
})

test('the site contacts nothing but itself', async ({ page }) => {
  const external: string[] = []
  page.on('request', (r) => {
    if (!/^(http:\/\/localhost|blob:)/.test(r.url())) external.push(r.url())
  })
  await openApp(page)
  await menu(page)
  await closeTop(page)
  await page.reload()
  await expect(page.getByText('2 of 8 completed')).toBeVisible()
  expect(external).toEqual([])
})
