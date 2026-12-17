/** The essential path in Safari's engine. Synthetic holds and native touch scrolling need a real iPhone. */
import { expect, test } from '@playwright/test'
import { addTickets, card, closeTop, laneOf, openApp, section, tab, titles } from './helpers'

test('capture, advance, edit, plan and reload', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(String(e)))
  await openApp(page)
  const input = await addTickets(page, 'To Do', ['One', 'Two'])
  await expect(input).toBeFocused()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Start: One' }).tap()
  expect((await titles(laneOf(page, 'in_progress'))).at(-1)).toBe('One')
  await card(page, 'Review project requirements').locator('.card-body').tap()
  await page.getByRole('checkbox', { name: 'Confirm scope with stakeholders' }).tap()
  await closeTop(page)
  await expect(card(page, 'Review project requirements').locator('.card-count')).toHaveText('3/4')
  await page.getByRole('button', { name: 'Show In Progress and Completed' }).tap()
  await expect(laneOf(page, 'completed')).toBeInViewport({ ratio: 0.99 })
  await tab(page, 'Planning').tap()
  await page.getByRole('button', { name: 'Close Sprint 01' }).tap()
  await page.getByRole('radio', { name: 'Sprint 02' }).check()
  await page.getByRole('button', { name: 'Close sprint', exact: true }).tap()
  await expect(section(page, 'Sprint 02').locator('.row')).toHaveCount(11)
  await page.reload()
  await expect(page.getByText('No active sprint')).toBeVisible()
  expect(errors).toEqual([])
})
