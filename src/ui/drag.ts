/**
 * Hold-to-drag for the board.
 *
 * Scrolling stays fully native: a touch that moves before the hold completes is
 * never intercepted, so swipes over a card scroll the lane or board. Only after
 * the hold lifts a card do we claim the gesture, by cancelling touchmove. The
 * lifted card's DOM node stays mounted until the drop, because browsers stop
 * delivering touch events for a removed target.
 */
import type { Status } from '../domain/types'
import { scrollMotion } from './motion'

const HOLD_MS = 280
const TOUCH_SLOP = 8
const MOUSE_SLOP = 5
const EDGE_Y = 56
const EDGE_X = 40
const EDGE_DWELL_MS = 350
const MAX_SPEED = 12
const OUTSIDE = 28

export interface DragView {
  id: string
  from: Status
  over: Status
  /** Insertion index among the destination lane's other cards. */
  index: number
  height: number
  /** The pointer left the board: releasing now cancels. */
  outside: boolean
}

interface Callbacks {
  onChange(view: DragView | null): void
  onDrop(id: string, status: Status, index: number): void
}

interface Lifted {
  ghost: HTMLElement
  source: HTMLElement
  grabX: number
  grabY: number
  fromIndex: number
  view: DragView
}

export const attachBoardDrag = (board: HTMLElement, callbacks: Callbacks): (() => void) => {
  let x = 0
  let y = 0
  let pending: { card: HTMLElement; x: number; y: number; timer: number; mouse: boolean } | null =
    null
  let lifted: Lifted | null = null
  let frame = 0
  let edgeSince = 0
  let quietUntil = 0

  const lanes = () => [...board.querySelectorAll<HTMLElement>('[data-lane]')]
  const cardsIn = (lane: HTMLElement) =>
    [...lane.querySelectorAll<HTMLElement>('[data-card-id]')].filter((c) => c !== lifted?.source)

  const clearPending = () => {
    if (pending) clearTimeout(pending.timer)
    pending = null
  }

  const lift = () => {
    if (!pending) return
    const { card } = pending
    clearPending()
    const lane = card.closest<HTMLElement>('[data-lane]')
    if (!lane || !card.isConnected) return
    const rect = card.getBoundingClientRect()
    const ghost = card.cloneNode(true) as HTMLElement
    ghost.removeAttribute('data-card-id')
    ghost.setAttribute('aria-hidden', 'true')
    ghost.classList.add('drag-ghost')
    ghost.style.width = `${rect.width}px`
    ghost.style.height = `${rect.height}px`
    document.body.append(ghost)
    const fromIndex = cardsIn(lane).indexOf(card)
    const from = lane.dataset.lane as Status
    lifted = {
      ghost,
      source: card,
      grabX: x - rect.left,
      grabY: y - rect.top,
      fromIndex,
      view: {
        id: card.dataset.cardId ?? '',
        from,
        over: from,
        index: fromIndex,
        height: rect.height,
        outside: false,
      },
    }
    edgeSince = 0
    navigator.vibrate?.(8)
    window.getSelection()?.removeAllRanges()
    callbacks.onChange(lifted.view)
    tick()
  }

  /**
   * Picks the insertion point whose gap would sit closest to the lifted card.
   * Card positions are first corrected for the gap already shown, so opening
   * the gap cannot flip the answer back and forth.
   */
  const insertionIndex = (lane: HTMLElement, centre: number, height: number): number => {
    const gap = lane.querySelector<HTMLElement>('[data-gap]')
    const list = lane.querySelector<HTMLElement>('[data-cards]')
    const spacing = list ? parseFloat(getComputedStyle(list).rowGap) || 0 : 0
    const shift = gap ? gap.getBoundingClientRect().height + spacing : 0
    const cards = cardsIn(lane)
    const tops: number[] = []
    let end = list?.getBoundingClientRect().top ?? 0
    for (const card of cards) {
      const r = card.getBoundingClientRect()
      const belowGap =
        gap && gap.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING ? shift : 0
      tops.push(r.top - belowGap)
      end = r.bottom - belowGap + spacing
    }
    tops.push(end)
    let best = 0
    tops.forEach((top, i) => {
      const distance = Math.abs(top + height / 2 - centre)
      if (distance < Math.abs((tops[best] ?? 0) + height / 2 - centre)) best = i
    })
    return best
  }

  const tick = () => {
    if (!lifted) return
    track()
    frame = requestAnimationFrame(tick)
  }

  /** Follows the pointer: moves the card, scrolls near edges, finds the drop point. */
  const track = () => {
    if (!lifted) return
    const { ghost, view, grabX, grabY, fromIndex } = lifted
    ghost.style.transform = `translate3d(${x - grabX}px, ${y - grabY}px, 0) scale(1.03)`

    const area = board.getBoundingClientRect()
    const outside = y < area.top - OUTSIDE || y > area.bottom + OUTSIDE
    const px = Math.max(area.left + 1, Math.min(x, area.right - 1))
    const lane = lanes().reduce<{ el: HTMLElement; d: number } | null>((best, el) => {
      const r = el.getBoundingClientRect()
      const d = Math.max(r.left - px, px - r.right, 0)
      return !best || d < best.d ? { el, d } : best
    }, null)?.el

    let next: DragView = { ...view, outside, over: view.from, index: fromIndex }
    if (lane && !outside) {
      const over = lane.dataset.lane as Status
      const scroller = lane.querySelector<HTMLElement>('[data-scroll]')
      if (scroller) {
        const r = scroller.getBoundingClientRect()
        const up = r.top + EDGE_Y - y
        const down = y - (r.bottom - EDGE_Y)
        const depth = Math.min(Math.max(up, down, 0) / EDGE_Y, 1)
        if (depth > 0) scroller.scrollTop += (up > 0 ? -1 : 1) * depth * MAX_SPEED
      }
      // Completed sorts itself: newest first on arrival, unchanged if already there.
      const index =
        over === 'completed'
          ? view.from === 'completed'
            ? fromIndex
            : 0
          : insertionIndex(lane, y - grabY + view.height / 2, view.height)
      next = { ...next, over, index }
    }

    // Holding near a side brings the neighbouring column in, one snap at a time.
    const direction = x > area.right - EDGE_X ? 1 : x < area.left + EDGE_X ? -1 : 0
    const limit = board.scrollWidth - board.clientWidth
    const canScroll = direction > 0 ? board.scrollLeft < limit - 1 : board.scrollLeft > 1
    if (direction === 0 || outside || !canScroll) edgeSince = 0
    else if (edgeSince === 0) edgeSince = performance.now()
    else if (performance.now() - edgeSince > EDGE_DWELL_MS) {
      board.scrollTo({ left: direction > 0 ? limit : 0, behavior: scrollMotion() })
      edgeSince = 0
    }

    if (next.over !== view.over || next.index !== view.index || next.outside !== view.outside) {
      lifted.view = next
      callbacks.onChange(next)
    }
  }

  const finish = (commit: boolean) => {
    clearPending()
    if (!lifted) return
    cancelAnimationFrame(frame)
    // The pointer may have moved since the last frame; drop where it is now.
    if (commit) track()
    const { ghost, view, fromIndex } = lifted
    lifted = null
    ghost.remove()
    quietUntil = performance.now() + 350
    callbacks.onChange(null)
    const moved = view.over !== view.from || view.index !== fromIndex
    if (commit && moved && !view.outside) callbacks.onDrop(view.id, view.over, view.index)
  }
  const cancel = () => finish(false)

  const begin = (target: EventTarget | null, cx: number, cy: number, mouse: boolean) => {
    const el = target instanceof Element ? target : null
    const card = el?.closest<HTMLElement>('[data-card-id]')
    // The quick action is its own target and never starts a drag.
    if (!card || el?.closest('[data-quick]')) return
    x = cx
    y = cy
    pending = { card, x, y, mouse, timer: mouse ? 0 : window.setTimeout(lift, HOLD_MS) }
  }

  const onTouchStart = (e: TouchEvent) => {
    quietUntil = 0
    const touch = e.touches[0]
    if (e.touches.length !== 1 || !touch) return cancel()
    begin(e.target, touch.clientX, touch.clientY, false)
  }
  const onTouchMove = (e: TouchEvent) => {
    const touch = e.touches[0]
    if (!touch) return
    if (pending) {
      if (Math.hypot(touch.clientX - pending.x, touch.clientY - pending.y) > TOUCH_SLOP) {
        clearPending()
      }
      return
    }
    if (!lifted) return
    if (e.cancelable) e.preventDefault()
    x = touch.clientX
    y = touch.clientY
  }
  const onTouchEnd = (e: TouchEvent) => {
    if (lifted && e.cancelable) e.preventDefault()
    finish(true)
  }
  const onPointerDown = (e: PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button === 0) {
      quietUntil = 0
      begin(e.target, e.clientX, e.clientY, true)
    }
  }
  const onPointerMove = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse') return
    if (pending?.mouse && Math.hypot(e.clientX - pending.x, e.clientY - pending.y) > MOUSE_SLOP) {
      lift()
    }
    if (lifted) {
      x = e.clientX
      y = e.clientY
    }
  }
  const onPointerUp = (e: PointerEvent) => {
    if (e.pointerType === 'mouse') finish(true)
  }
  // Native scrolling began: this was never a hold.
  const onScroll = () => {
    if (!lifted) clearPending()
  }
  const onClick = (e: MouseEvent) => {
    if (performance.now() > quietUntil) return
    quietUntil = 0
    e.preventDefault()
    e.stopPropagation()
  }
  const onContextMenu = (e: Event) => {
    if (lifted || pending) e.preventDefault()
  }
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && lifted) {
      e.stopPropagation()
      cancel()
    }
  }
  const noNativeDrag = (e: Event) => e.preventDefault()

  const events = new AbortController()
  const { signal } = events
  board.addEventListener('touchstart', onTouchStart, { passive: true, signal })
  board.addEventListener('touchmove', onTouchMove, { passive: false, signal })
  board.addEventListener('touchend', onTouchEnd, { passive: false, signal })
  board.addEventListener('touchcancel', cancel, { signal })
  board.addEventListener('pointerdown', onPointerDown, { signal })
  board.addEventListener('scroll', onScroll, { capture: true, passive: true, signal })
  board.addEventListener('click', onClick, { capture: true, signal })
  board.addEventListener('contextmenu', onContextMenu, { signal })
  board.addEventListener('dragstart', noNativeDrag, { signal })
  window.addEventListener('pointermove', onPointerMove, { signal })
  window.addEventListener('pointerup', onPointerUp, { signal })
  window.addEventListener('keydown', onKey, { capture: true, signal })
  window.addEventListener('blur', cancel, { signal })
  document.addEventListener('visibilitychange', cancel, { signal })
  return () => {
    cancel()
    events.abort()
  }
}
