import { expect, test } from '@playwright/test'
import {
  addTickets,
  boardLeft,
  card,
  centre,
  closeTop,
  Finger,
  laneOf,
  openApp,
  tab,
  titles,
} from './helpers'

const TODO = [
  'Prepare weekly presentation',
  'Update documentation',
  'Review budget proposal',
  'Organize project files',
]

test('cold start shows the sample; a fresh start stays empty after reload', async ({ page }) => {
  await openApp(page, false)
  await expect(page.getByText('You’re exploring a sample workspace').first()).toBeVisible()
  await expect(page.getByText('2 of 8 completed')).toBeVisible()
  await page.getByRole('button', { name: 'Start fresh' }).tap()
  await page.getByRole('dialog').getByRole('button', { name: 'Start fresh' }).tap()
  await expect(page.getByRole('heading', { name: 'No active sprint' })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('heading', { name: 'No active sprint' })).toBeVisible()
  await expect(page.getByText('exploring a sample')).toHaveCount(0)
  await page.getByRole('button', { name: 'Go to Planning' }).tap()
  await expect(page.getByRole('heading', { name: 'Planning', level: 1 })).toBeVisible()
})

test('dismissing the banner lasts across visits', async ({ page }) => {
  await openApp(page)
  await page.reload()
  await expect(page.getByText('2 of 8 completed')).toBeVisible()
  await expect(page.getByText('exploring a sample')).toHaveCount(0)
})

for (const width of [320, 390, 430]) {
  test(`shows exactly two full columns at each stop (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 740 })
    await openApp(page)
    const visible = () =>
      page.locator('[data-lane]').evaluateAll((lanes) =>
        lanes
          .filter((l) => {
            const r = l.getBoundingClientRect()
            return r.right > 0.5 && r.left < innerWidth - 0.5
          })
          .map((l) => {
            const r = l.getBoundingClientRect()
            return [(l as HTMLElement).dataset.lane, r.left >= 0 && r.right <= innerWidth]
          }),
      )
    expect(await visible()).toEqual([
      ['todo', true],
      ['in_progress', true],
    ])
    await page.getByRole('button', { name: 'Show In Progress and Completed' }).tap()
    await expect.poll(visible).toEqual([
      ['in_progress', true],
      ['completed', true],
    ])
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
  })
}

test.describe('capture', () => {
  test('takes three titles in a row without leaving the keyboard', async ({ page }) => {
    await openApp(page)
    const input = await addTickets(page, 'To Do', ['Alpha', '  Beta ', 'Gamma'])
    await expect(input).toBeFocused()
    await expect(input).toHaveValue('')
    expect(await titles(laneOf(page, 'todo'))).toEqual([...TODO, 'Alpha', 'Beta', 'Gamma'])
    await page.keyboard.press('Enter')
    await page.keyboard.type('   ')
    await page.keyboard.press('Enter')
    await expect(laneOf(page, 'todo').locator('.card')).toHaveCount(7)
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await page.reload()
    expect(await titles(laneOf(page, 'todo'))).toEqual([...TODO, 'Alpha', 'Beta', 'Gamma'])
  })
  test('keeps a draft on blur, closes when empty, ignores composition Enter', async ({ page }) => {
    await openApp(page)
    const input = await addTickets(page, 'To Do', [])
    await page.keyboard.type('Draft')
    await input.dispatchEvent('keydown', { key: 'Enter', isComposing: true })
    await input.dispatchEvent('keydown', { key: 'Enter', keyCode: 229 })
    await input.blur()
    await expect(input).toHaveValue('Draft')
    await tab(page, 'Planning').tap()
    await tab(page, 'Active Sprint').tap()
    await expect(input).toHaveValue('Draft')
    await expect(laneOf(page, 'todo').locator('.card')).toHaveCount(4)
    await page.getByRole('button', { name: 'Discard draft' }).tap()
    await page.getByRole('button', { name: 'Add ticket to To Do' }).tap()
    await input.blur()
    await expect(page.getByRole('button', { name: 'Add ticket to To Do' })).toBeVisible()
  })
  test('stays visible above the keyboard in a crowded lane', async ({ page }) => {
    await openApp(page)
    const names = Array.from({ length: 12 }, (_, i) => `Item ${i + 1}`)
    const input = await addTickets(page, 'To Do', names)
    // Android resizes the page for its keyboard; reproduce that size.
    await page.setViewportSize({ width: 390, height: 420 })
    await expect(page.getByRole('navigation')).toBeHidden()
    await page.keyboard.type('Visible')
    await page.keyboard.press('Enter')
    await expect(input).toBeInViewport({ ratio: 1 })
    await page.setViewportSize({ width: 390, height: 780 })
    await expect(page.getByRole('navigation')).toBeVisible()
  })
})

test.describe('one-tap actions', () => {
  test('advance twice, undo, and survive reload', async ({ page }) => {
    await openApp(page)
    const title = 'Update documentation'
    // Raw taps: locator.tap() may itself scroll a card that is still animating.
    const tapAction = async (name: string) => {
      const { box } = await centre(page.getByRole('button', { name: `${name}: ${title}` }))
      await page.touchscreen.tap(box.x + box.width - 14, box.y + box.height - 14)
    }
    await tapAction('Start')
    expect((await titles(laneOf(page, 'in_progress'))).at(-1)).toBe(title)
    await tapAction('Complete')
    await expect(page.getByText('3 of 8 completed')).toBeVisible()
    expect((await titles(laneOf(page, 'completed')))[0]).toBe(title)
    expect(await boardLeft(page)).toBe(0)
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await page.getByRole('button', { name: 'Undo' }).tap()
    await expect(page.getByText('2 of 8 completed')).toBeVisible()
    await page.reload()
    expect((await titles(laneOf(page, 'in_progress'))).at(-1)).toBe(title)
    await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '2')
  })
  for (const width of [320, 390]) {
    test(`send In Progress work back to To Do with one tap (${width}px)`, async ({ page }) => {
      await page.setViewportSize({ width, height: 740 })
      await openApp(page)
      const title = 'Review project requirements'
      const back = page.getByRole('button', { name: `Return to To Do: ${title}` })
      const done = page.getByRole('button', { name: `Complete: ${title}` })
      const count = card(page, title).locator('.card-count')
      const [b, d, c] = [await centre(back), await centre(done), await centre(count)]
      for (const { box } of [b, d]) {
        expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44)
      }
      expect(b.box.x + b.box.width).toBeLessThanOrEqual(d.box.x + 0.5)
      // Beside or above the actions, the count never lies under their touch areas.
      const overlaps = (p: typeof c.box, q: typeof c.box) =>
        p.x + 0.5 < q.x + q.width &&
        q.x + 0.5 < p.x + p.width &&
        p.y + 0.5 < q.y + q.height &&
        q.y + 0.5 < p.y + p.height
      expect([overlaps(c.box, b.box), overlaps(c.box, d.box)]).toEqual([false, false])
      // The middle of the card still opens it.
      const middle = await centre(card(page, title))
      await page.touchscreen.tap(middle.x, middle.y)
      await expect(page.getByRole('dialog')).toBeVisible()
      await closeTop(page)
      await page.touchscreen.tap(b.x, b.y)
      expect(await titles(laneOf(page, 'todo'))).toEqual([...TODO, title])
      expect(await titles(laneOf(page, 'in_progress'))).toEqual(['Investigate performance issue'])
      await expect(count).toHaveText('2/4')
      await expect(page.getByRole('dialog')).toHaveCount(0)
      expect(await boardLeft(page)).toBe(0)
      await page.getByRole('button', { name: 'Undo' }).tap()
      expect((await titles(laneOf(page, 'in_progress')))[0]).toBe(title)
    })
  }
  test('return completed work to In Progress in the same sprint', async ({ page }) => {
    await openApp(page)
    await page.getByRole('button', { name: 'Show In Progress and Completed' }).tap()
    await page.getByRole('button', { name: 'Return to In Progress: Schedule kickoff' }).tap()
    await expect(page.getByText('1 of 8 completed')).toBeVisible()
    expect((await titles(laneOf(page, 'in_progress'))).at(-1)).toBe('Schedule kickoff meeting')
  })
})

test.describe('touch', () => {
  test('a horizontal swipe over a card scrolls one stop and changes nothing', async ({ page }) => {
    await openApp(page)
    const finger = await Finger.on(page)
    const { x, y } = await centre(card(page, 'Investigate performance'))
    await finger.swipe(x, y, x - 190, y)
    await expect.poll(() => boardLeft(page)).toBeGreaterThan(150)
    await expect(page.getByRole('button', { name: 'Show In Progress and Completed' })).toHaveAttribute(
      'aria-current',
      'true',
    )
    await finger.swipe(100, y, 320, y)
    await expect.poll(() => boardLeft(page)).toBe(0)
    expect(await titles(laneOf(page, 'todo'))).toEqual(TODO)
    await expect(page.getByText('2 of 8 completed')).toBeVisible()
    await expect(page.getByRole('dialog')).toHaveCount(0)
  })

  test('a vertical swipe scrolls only the touched lane, and position is kept', async ({ page }) => {
    await openApp(page)
    const input = await addTickets(
      page,
      'To Do',
      Array.from({ length: 10 }, (_, i) => `Item ${i + 1}`),
    )
    await input.blur()
    const top = (s: 'todo' | 'in_progress') =>
      laneOf(page, s)
        .locator('[data-scroll]')
        .evaluate((el) => el.scrollTop)
    await laneOf(page, 'todo')
      .locator('[data-scroll]')
      .evaluate((el) => (el.scrollTop = 0))
    const finger = await Finger.on(page)
    const { x, y } = await centre(card(page, 'Organize project files'))
    await finger.swipe(x, y, x, y - 220)
    const scrolled = await top('todo')
    expect(scrolled).toBeGreaterThan(100)
    expect(await top('in_progress')).toBe(0)
    expect(await boardLeft(page)).toBe(0)
    await expect(page.getByRole('dialog')).toHaveCount(0)

    await tab(page, 'Planning').tap()
    await tab(page, 'Active Sprint').tap()
    expect(await top('todo')).toBe(scrolled)
    await card(page, 'Item 4').locator('.card-body').tap()
    await closeTop(page)
    expect(await top('todo')).toBe(scrolled)
  })

  test('hold then drag reorders within a lane', async ({ page }) => {
    await openApp(page)
    const finger = await Finger.on(page)
    const { x, y } = await finger.hold(card(page, 'Prepare weekly'))
    const target = await centre(card(page, 'Review budget'))
    await finger.move(x, y + (target.y - y) - 4)
    await expect(laneOf(page, 'todo').locator('[data-gap]')).toBeVisible()
    await finger.up()
    expect(await titles(laneOf(page, 'todo'))).toEqual([TODO[1], TODO[2], TODO[0], TODO[3]])
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await page.getByRole('button', { name: 'Undo' }).tap()
    expect(await titles(laneOf(page, 'todo'))).toEqual(TODO)
  })

  test('hold then drag across lanes picks status and position together', async ({ page }) => {
    await openApp(page)
    const finger = await Finger.on(page)
    await finger.hold(card(page, 'Organize project files'))
    const target = await centre(card(page, 'Investigate performance'))
    await finger.move(target.x - 20, target.y, 20)
    await expect(laneOf(page, 'in_progress')).toHaveClass(/target/)
    expect(await boardLeft(page)).toBe(0)
    await finger.up()
    expect(await titles(laneOf(page, 'in_progress'))).toEqual([
      'Review project requirements',
      'Organize project files',
      'Investigate performance issue',
    ])
    expect(await titles(laneOf(page, 'todo'))).toEqual(TODO.slice(0, 3))
  })

  test('holding at the side edge brings in Completed and drops there', async ({ page }) => {
    await openApp(page)
    const finger = await Finger.on(page)
    const { y } = await finger.hold(card(page, 'Prepare weekly'))
    await finger.move(382, y, 20)
    await expect.poll(() => boardLeft(page)).toBeGreaterThan(150)
    await page.waitForTimeout(300)
    await finger.move(290, y + 20)
    await expect(laneOf(page, 'completed')).toHaveClass(/target/)
    await finger.up()
    expect((await titles(laneOf(page, 'completed')))[0]).toBe('Prepare weekly presentation')
    await expect(page.getByText('3 of 8 completed')).toBeVisible()
    expect(await boardLeft(page)).toBeGreaterThan(150)
  })

  test('holding near the bottom edge scrolls the lane', async ({ page }) => {
    await openApp(page)
    const input = await addTickets(
      page,
      'To Do',
      Array.from({ length: 8 }, (_, i) => `Item ${i + 1}`),
    )
    await input.blur()
    const scroller = laneOf(page, 'todo').locator('[data-scroll]')
    await scroller.evaluate((el) => (el.scrollTop = 0))
    const finger = await Finger.on(page)
    const { x } = await finger.hold(card(page, 'Prepare weekly'))
    const { box } = await centre(scroller)
    await finger.move(x, box.y + box.height - 10)
    await expect
      .poll(() => scroller.evaluate((el) => el.scrollHeight - el.clientHeight - el.scrollTop))
      .toBeLessThan(2)
    await finger.up()
    expect((await titles(laneOf(page, 'todo'))).indexOf(TODO[0]!)).toBeGreaterThan(8)
  })

  for (const how of ['system cancel', 'second finger', 'Escape', 'release off the board'] as const) {
    test(`${how} restores the original order`, async ({ page }) => {
      await openApp(page)
      const finger = await Finger.on(page)
      const { x, y } = await finger.hold(card(page, 'Prepare weekly'))
      await finger.move(x + 180, y + 120)
      await expect(laneOf(page, 'in_progress')).toHaveClass(/target/)
      if (how === 'system cancel') await finger.cancel()
      if (how === 'second finger') await finger.secondFinger()
      if (how === 'Escape') await page.keyboard.press('Escape')
      if (how === 'release off the board') {
        await finger.move(x, 20)
        await expect(page.locator('.lane.target')).toHaveCount(0)
        await finger.up()
      }
      await expect(page.locator('.drag-ghost')).toHaveCount(0)
      expect(await titles(laneOf(page, 'todo'))).toEqual(TODO)
      expect(await titles(laneOf(page, 'in_progress'))).toHaveLength(2)
      await expect(page.getByRole('button', { name: 'Undo' })).toHaveCount(0)
    })
  }

  test('a hold released in place neither moves nor opens the ticket', async ({ page }) => {
    await openApp(page)
    const finger = await Finger.on(page)
    await finger.hold(card(page, 'Update documentation'))
    await finger.up()
    await page.waitForTimeout(100)
    expect(await titles(laneOf(page, 'todo'))).toEqual(TODO)
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await card(page, 'Update documentation').locator('.card-body').tap()
    await expect(page.getByRole('dialog')).toBeVisible()
  })
})

test('mouse dragging works too', async ({ page }) => {
  await openApp(page)
  const from = await centre(card(page, 'Prepare weekly'))
  const to = await centre(card(page, 'Investigate performance'))
  await page.mouse.move(from.x, from.y - 10)
  await page.mouse.down()
  await page.mouse.move(to.x, to.y + 60, { steps: 10 })
  await page.mouse.up()
  expect((await titles(laneOf(page, 'in_progress'))).at(-1)).toBe('Prepare weekly presentation')
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('ticket actions move and reorder without dragging', async ({ page }) => {
  await openApp(page)
  await card(page, 'Organize project files').locator('.card-body').tap()
  await page.getByRole('button', { name: 'Move to top' }).tap()
  await expect(page.getByText('Priority 1 of 4')).toBeVisible()
  await page.getByRole('button', { name: 'Move down' }).tap()
  await page.getByRole('button', { name: 'In Progress', exact: true }).tap()
  await closeTop(page)
  expect((await titles(laneOf(page, 'in_progress'))).at(-1)).toBe('Organize project files')
})

for (const [width, font] of [
  [320, 16],
  [360, 16],
  [390, 16],
  [390, 24],
] as const) {
  test(`a 100/100 count clears both actions (${width}px, ${font}px text)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 740 })
    await openApp(page)
    const c = card(page, 'Review project requirements')
    await c.locator('.card-body').tap()
    await page.getByRole('button', { name: 'Edit description' }).tap()
    await page.getByLabel('Description in Markdown').fill('- [x] done\n'.repeat(100))
    await page.getByRole('button', { name: 'Done', exact: true }).tap()
    await closeTop(page)
    await page.addStyleTag({ content: `html { font-size: ${font}px }` })
    const count = c.locator('.card-count')
    await expect(count).toHaveText('100/100')
    const box = (await count.boundingBox())!
    for (const action of await c.locator('.card-action').all()) {
      const a = (await action.boundingBox())!
      const apart =
        box.x + box.width <= a.x + 0.5 ||
        a.x + a.width <= box.x + 0.5 ||
        box.y + box.height <= a.y + 0.5
      expect(apart).toBe(true)
    }
  })
}

test('very long titles wrap without overflow', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await openApp(page)
  const long = `${'Supercalifragilistic'.repeat(6)} and quite a few ordinary words after it`
  await addTickets(page, 'To Do', [long])
  const overflow = await card(page, 'Supercali').evaluate((el) => el.scrollWidth - el.clientWidth)
  expect(overflow).toBeLessThanOrEqual(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
})
