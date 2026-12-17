import { expect, test } from '@playwright/test'
import { addTickets, card, closeTop, laneOf, openApp, tab } from './helpers'

test('checklist toggles update the Markdown and card count, not the status', async ({ page }) => {
  await openApp(page)
  const c = card(page, 'Review project requirements')
  await expect(c.locator('.card-count')).toHaveText('2/4')
  await c.locator('.card-body').tap()
  // Opening details must not raise the keyboard.
  expect(await page.evaluate(() => document.activeElement?.matches('input, textarea'))).toBe(false)
  for (const name of ['Confirm scope with stakeholders', 'Agree on success measures']) {
    await page.getByRole('checkbox', { name }).tap()
  }
  await page.getByRole('button', { name: 'Edit description' }).tap()
  await expect(page.getByLabel('Description in Markdown')).toHaveValue(
    /- \[x\] Confirm scope[^]*- \[x\] Agree/,
  )
  await page.getByRole('button', { name: 'Done', exact: true }).tap()
  await closeTop(page)
  await expect(c.locator('.card-count')).toHaveText('4/4')
  await expect(laneOf(page, 'in_progress').locator('.card')).toHaveCount(2)
})

test('edits save on dismissal, can be undone, and a title is never lost', async ({ page }) => {
  await openApp(page)
  await card(page, 'Update documentation').locator('.card-body').tap()
  const title = page.getByRole('textbox', { name: 'Title' })
  await title.fill('')
  await expect(page.getByText('A title is required')).toBeVisible()
  await page.keyboard.press('Escape')
  await card(page, 'Update documentation').locator('.card-body').tap()
  await title.fill('Renamed')
  await page.locator('.scrim').tap({ position: { x: 100, y: 20 } })
  await expect(card(page, 'Renamed')).toBeVisible()
  await page.getByRole('button', { name: 'Undo' }).tap()
  await expect(card(page, 'Update documentation')).toBeVisible()
})

test('untrusted Markdown renders inertly', async ({ page }) => {
  const requests: string[] = []
  page.on('request', (r) => requests.push(r.url()))
  page.on('dialog', () => expect.soft(false, 'script ran').toBe(true))
  await openApp(page)
  await card(page, 'Review budget').locator('.card-body').tap()
  await page.getByRole('button', { name: 'Edit description' }).tap()
  await page
    .getByLabel('Description in Markdown')
    .fill(
      '<img src=x onerror=alert(1)><script>alert(1)</script>\n\n[bad](javascript:alert(1)) [ok](https://example.com)\n\n![pic](https://tracker.example/p.png)\n\n`- [ ] code`',
    )
  await page.getByRole('button', { name: 'Done', exact: true }).tap()
  const md = page.locator('.markdown')
  await expect(md.getByRole('link', { name: 'ok' })).toHaveAttribute('rel', /noopener/)
  expect(await md.locator('img, script, input').count()).toBe(0)
  expect(await md.locator('a[href^="javascript"]').count()).toBe(0)
  expect(requests.filter((u) => !u.startsWith('http://localhost'))).toEqual([])
})

test('the sheet expands, and pulling its handle down dismisses it', async ({ page }) => {
  await openApp(page)
  await card(page, 'Review budget').locator('.card-body').tap()
  const sheet = page.getByRole('dialog')
  await page.waitForTimeout(350)
  const before = (await sheet.boundingBox())!.height
  const drag = async (dy: number) => {
    const box = (await page.locator('.sheet-handle').boundingBox())!
    await page.mouse.move(box.x + box.width / 2, box.y + 12)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width / 2, box.y + 12 + dy, { steps: 5 })
    await page.mouse.up()
  }
  await drag(-60)
  await expect.poll(async () => (await sheet.boundingBox())!.height).toBeGreaterThan(before + 100)
  await drag(150)
  await expect(sheet).toHaveCount(0)
})

test('delete goes to Trash; restore keeps identity; purge needs confirmation', async ({ page }) => {
  await openApp(page)
  const c = card(page, 'Update documentation')
  const id = await c.getAttribute('data-card-id')
  const remove = async () => {
    await c.locator('.card-body').tap()
    await page.getByRole('button', { name: 'Ticket actions' }).tap()
    await page.getByRole('button', { name: 'Delete ticket' }).tap()
    await expect(c).toHaveCount(0)
  }
  await remove()
  await page.getByRole('button', { name: 'Undo' }).tap()
  await expect(c).toBeVisible()
  await remove()
  await page.reload()
  await page.getByRole('button', { name: 'More', exact: true }).tap()
  await page.getByRole('button', { name: /^Trash/ }).tap()
  await page.getByRole('button', { name: 'Restore Update documentation' }).tap()
  await closeTop(page)
  await closeTop(page)
  await expect(laneOf(page, 'todo').locator('.card').nth(1)).toHaveAttribute('data-card-id', id!)
  await remove()
  await page.getByRole('button', { name: 'More', exact: true }).tap()
  await page.getByRole('button', { name: /^Trash/ }).tap()
  await page.getByRole('button', { name: 'Delete Update documentation permanently' }).tap()
  await page.getByRole('button', { name: 'Delete permanently' }).tap()
  await expect(page.getByText('Trash is empty.')).toBeVisible()
})

test('search finds work everywhere and keeps its query after opening a ticket', async ({
  page,
}) => {
  await openApp(page)
  await tab(page, 'Planning').tap()
  await page.getByRole('button', { name: 'Search', exact: true }).tap()
  const box = page.getByRole('searchbox')
  await expect(box).toBeFocused()
  await box.fill('review')
  const results = page.getByRole('dialog', { name: 'Search tickets' })
  await expect(results.locator('.row')).toHaveCount(4)
  await expect(results.getByRole('region')).toHaveCount(3)
  await results.getByRole('button', { name: 'Review long-term objectives' }).tap()
  await expect(page.getByText('Where should this be in a year?')).toBeVisible()
  await closeTop(page)
  await expect(box).toHaveValue('review')
})

test('appearance follows the system and can be overridden for good', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  await openApp(page)
  const colour = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor)
  expect(await colour()).toBe('rgb(12, 19, 34)')
  await page.getByRole('button', { name: 'More', exact: true }).tap()
  await page.getByRole('button', { name: 'Light' }).tap()
  expect(await colour()).toBe('rgb(237, 242, 249)')
  await page.reload()
  expect(await colour()).toBe('rgb(237, 242, 249)')
})

test('focus returns to the card after closing details with the keyboard', async ({ page }) => {
  await openApp(page)
  await addTickets(page, 'To Do', ['Keyboard'])
  await page.keyboard.press('Escape')
  const body = card(page, 'Keyboard').locator('.card-body')
  await body.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(body).toBeFocused()
})
