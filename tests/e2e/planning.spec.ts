import { expect, test, type Page } from '@playwright/test'
import {
  addTickets,
  centre,
  closeTop,
  Finger,
  laneOf,
  openApp,
  row,
  section,
  tab,
  titles,
} from './helpers'

const openPlanning = async (page: Page) => {
  await openApp(page)
  await tab(page, 'Planning').tap()
}
const count = (page: Page, name: string) => section(page, name).locator('.section-count').first()

test('adds to a planned sprint and the backlog, showing titles only', async ({ page }) => {
  await openPlanning(page)
  await addTickets(page, 'Sprint 02', ['Planned one'])
  const input = await addTickets(page, 'Backlog', ['Backlog one'])
  await expect(input).toBeFocused()
  expect((await section(page, 'Sprint 02').locator('.row').allTextContents()).at(-1)).toContain(
    'Planned one',
  )
  expect((await section(page, 'Backlog').locator('.row').allTextContents()).at(-1)).toContain(
    'Backlog one',
  )
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.locator('.planning').getByText('2/4')).toHaveCount(0)
})

test('swiping left reveals Move; swiping right sends to the active sprint', async ({ page }) => {
  await openPlanning(page)
  const finger = await Finger.on(page)
  let at = await centre(row(page, 'Review stakeholder feedback'))
  await finger.swipe(at.x + 80, at.y, at.x - 60, at.y)
  await page.getByRole('button', { name: 'Move Review stakeholder feedback' }).tap()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('button', { name: 'Sprint 02' })).toHaveCount(0)
  await dialog.getByRole('button', { name: 'Backlog' }).tap()
  await expect(count(page, 'Backlog')).toHaveText('4')
  await expect(count(page, 'Sprint 02')).toHaveText('2')

  at = await centre(row(page, 'Prepare project roadmap'))
  await finger.swipe(at.x - 80, at.y, at.x - 30, at.y)
  await expect(count(page, 'Sprint 02')).toHaveText('2')
  await finger.swipe(at.x - 80, at.y, at.x + 60, at.y)
  await expect(count(page, 'Sprint 01')).toHaveText('9')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await tab(page, 'Active Sprint').tap()
  expect((await titles(laneOf(page, 'todo'))).at(-1)).toBe('Prepare project roadmap')
})

test('a vertical swipe over a row scrolls the page instead', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 560 })
  await openPlanning(page)
  const finger = await Finger.on(page)
  const at = await centre(row(page, 'Explore automation'))
  await finger.swipe(at.x, at.y, at.x + 4, at.y - 180)
  expect(await page.locator('.planning').evaluate((el) => el.scrollTop)).toBeGreaterThan(80)
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('moves by tap from details', async ({ page }) => {
  await openPlanning(page)
  await row(page, 'Organize reference materials').tap()
  await page.getByRole('button', { name: /Backlog · Move/ }).tap()
  await page.getByRole('button', { name: 'Sprint 02', exact: true }).tap()
  await closeTop(page)
  await expect(count(page, 'Sprint 02')).toHaveText('4')
})

test('the full sprint lifecycle, with history intact', async ({ page }) => {
  await openPlanning(page)
  // Marked aria-disabled but still tappable, so that it can explain itself.
  await page.getByRole('button', { name: 'Start Sprint 02' }).tap({ force: true })
  await expect(page.getByText('Close Sprint 01 before starting')).toBeVisible()

  const openClose = () => page.getByRole('button', { name: 'Close Sprint 01' }).tap()
  const confirm = page.getByRole('button', { name: 'Close sprint', exact: true })
  await openClose()
  await page.getByRole('radio', { name: 'Sprint 02' }).check()
  await page.getByRole('button', { name: 'Cancel' }).tap()
  await expect(count(page, 'Sprint 01')).toHaveText('8')

  await openClose()
  await expect(page.locator('.totals')).toContainText('Completed2Unfinished6')
  await expect(page.getByRole('radio', { checked: true })).toHaveCount(0)
  await expect(confirm).toBeDisabled()
  await page.getByRole('radio', { name: 'Sprint 02' }).check()
  await confirm.tap()
  await expect(count(page, 'Sprint 02')).toHaveText('9')
  await tab(page, 'Active Sprint').tap()
  await expect(page.getByText('No active sprint')).toBeVisible()
  await tab(page, 'Planning').tap()

  // Undo restores the sprint and every transfer together; then close again.
  await page.getByRole('button', { name: 'Undo' }).tap()
  await expect(count(page, 'Sprint 01')).toHaveText('8')
  await expect(count(page, 'Sprint 02')).toHaveText('3')
  await openClose()
  await expect(confirm).toBeDisabled()
  await page.getByRole('radio', { name: 'Sprint 02' }).check()
  await confirm.tap()

  await page.getByRole('button', { name: 'Start Sprint 02' }).tap()
  await tab(page, 'Active Sprint').tap()
  await expect(page.getByText('0 of 9 completed')).toBeVisible()
  expect(await titles(laneOf(page, 'in_progress'))).toHaveLength(2)

  // Edit an archived checklist found through search, then reopen the ticket.
  await page.getByRole('button', { name: 'Search', exact: true }).tap()
  await page.getByRole('searchbox').fill('development environment')
  await page.getByRole('button', { name: 'Set up development environment' }).tap()
  await page.getByRole('button', { name: 'Edit description' }).tap()
  await page.getByLabel('Description in Markdown').fill('- [ ] first\n- [ ] second')
  await page.getByRole('button', { name: 'Done', exact: true }).tap()
  await page.getByRole('checkbox', { name: 'second' }).tap()
  await page.getByRole('button', { name: /^Reopen ticket/ }).tap()
  await expect(page.getByRole('button', { name: /Backlog · Move/ })).toBeVisible()
  await expect(page.getByRole('checkbox', { name: 'second' })).toBeChecked()
  await closeTop(page)
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).tap()

  await tab(page, 'Planning').tap()
  await expect(row(page, 'Set up development environment')).toBeVisible()
  await section(page, 'Archive').locator('.section-toggle').first().tap()
  await expect(section(page, 'Archive')).toContainText(
    'Closed with 2 of 8 completed · 6 rolled over · 1 archived now',
  )

  // Backlog this time, then a sprint with nothing unfinished.
  await page.getByRole('button', { name: 'Close Sprint 02' }).tap()
  await page.getByRole('radio', { name: 'Backlog' }).check()
  await confirm.tap()
  await expect(count(page, 'Backlog')).toHaveText('13')
  await page.getByRole('button', { name: 'New sprint' }).tap()
  await expect(page.getByLabel('Name')).toHaveValue('Sprint 03')
  await page.getByRole('button', { name: 'Create sprint' }).tap()
  await page.getByRole('button', { name: 'Start Sprint 03' }).tap()
  await page.getByRole('button', { name: 'Close Sprint 03' }).tap()
  await expect(page.getByRole('radio')).toHaveCount(0)
  await confirm.tap()
  await expect(section(page, 'Sprint 03')).toContainText('Closed with 0 of 0')
})

test('sprint dates are checked and only empty sprints can be deleted', async ({ page }) => {
  await openPlanning(page)
  await page.getByRole('button', { name: 'More for Sprint 02' }).tap()
  await expect(page.getByRole('button', { name: 'Delete sprint' })).toBeDisabled()
  await page.getByRole('button', { name: 'Edit name and dates' }).tap()
  await page.getByLabel('Name').fill('Launch')
  await page.getByLabel('Start date').fill('2026-03-10')
  await page.getByLabel('End date').fill('2026-03-01')
  await expect(page.getByRole('button', { name: 'Save sprint' })).toBeDisabled()
  await page.getByLabel('End date').fill('2026-03-20')
  await page.getByRole('button', { name: 'Save sprint' }).tap()
  await expect(section(page, 'Launch')).toContainText('Mar 10')
  await page.getByRole('button', { name: 'New sprint' }).tap()
  await page.getByRole('button', { name: 'Create sprint' }).tap()
  await page.getByRole('button', { name: /More for Sprint/ }).last().tap()
  await page.getByRole('button', { name: 'Delete sprint' }).tap()
  await expect(page.locator('.planning > .section')).toHaveCount(5)
})
