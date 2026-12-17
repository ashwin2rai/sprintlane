import { expect, type CDPSession, type Locator, type Page } from '@playwright/test'

export const laneOf = (page: Page, status: 'todo' | 'in_progress' | 'completed') =>
  page.locator(`[data-lane="${status}"]`)
export const titles = (lane: Locator) => lane.locator('.card-title').allTextContents()
export const card = (page: Page, title: string) => page.locator('[data-card-id]', { hasText: title })
export const row = (page: Page, title: string) => page.locator('[data-row-id]', { hasText: title })
export const section = (page: Page, name: string) =>
  page.getByRole('region', { name, exact: true })
export const tab = (page: Page, name: 'Active Sprint' | 'Planning') =>
  page.getByRole('navigation').getByRole('button', { name })
export const boardLeft = (page: Page) => page.locator('.board').evaluate((el) => el.scrollLeft)
export const closeTop = (page: Page) =>
  page.getByRole('button', { name: 'Close', exact: true }).last().tap()

export const openApp = async (page: Page, dismiss = true) => {
  await page.goto('./')
  if (dismiss) await page.getByRole('button', { name: 'Dismiss' }).tap()
}

export const centre = async (target: Locator) => {
  const box = await target.boundingBox()
  if (!box) throw new Error('target is not visible')
  return { x: box.x + box.width / 2, y: box.y + box.height / 2, box }
}

/** Trusted touch input through the browser's own pipeline, so native scrolling is real. */
export class Finger {
  private constructor(
    private readonly cdp: CDPSession,
    private readonly page: Page,
  ) {}
  private at = { x: 0, y: 0 }
  static on = async (page: Page) => new Finger(await page.context().newCDPSession(page), page)

  private send(type: 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel', points: object[]) {
    return this.cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points as never })
  }
  async down(x: number, y: number) {
    this.at = { x, y }
    await this.send('touchStart', [{ x, y, id: 0 }])
  }
  async move(x: number, y: number, steps = 12) {
    const from = this.at
    for (let i = 1; i <= steps; i++) {
      this.at = {
        x: from.x + ((x - from.x) * i) / steps,
        y: from.y + ((y - from.y) * i) / steps,
      }
      await this.send('touchMove', [{ ...this.at, id: 0 }])
      await this.page.waitForTimeout(16)
    }
  }
  up = () => this.send('touchEnd', [])
  cancel = () => this.send('touchCancel', [])
  async secondFinger() {
    await this.send('touchStart', [
      { ...this.at, id: 0 },
      { x: 20, y: 300, id: 1 },
    ])
  }
  async swipe(x1: number, y1: number, x2: number, y2: number) {
    await this.down(x1, y1)
    await this.move(x2, y2, 8)
    await this.up()
    await this.page.waitForTimeout(500)
  }
  /** Presses until the card lifts. */
  async hold(target: Locator) {
    const { x, y } = await centre(target)
    await this.down(x, y - 8)
    await expect(this.page.locator('.drag-ghost')).toBeVisible()
    return { x, y: y - 8 }
  }
}

export const addTickets = async (page: Page, listName: string, names: string[]) => {
  await page.getByRole('button', { name: `Add ticket to ${listName}` }).tap()
  const input = page.getByRole('textbox', { name: `New ticket title for ${listName}` })
  for (const name of names) {
    await expect(input).toBeFocused()
    await page.keyboard.type(name)
    await page.keyboard.press('Enter')
  }
  return input
}
