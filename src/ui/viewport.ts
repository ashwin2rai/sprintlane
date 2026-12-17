/**
 * Keeps the app inside the visible area. iOS lays its keyboard over the page, so
 * height comes from visualViewport. While typing, the tab bar steps aside.
 */
export const trackViewport = () => {
  const vv = window.visualViewport
  if (!vv) return
  const root = document.documentElement
  const tallest = new Map<number, number>()
  const update = () => {
    if (vv.scale > 1.01) return // pinch zoom, not a keyboard
    const width = Math.round(vv.width)
    const full = Math.max(tallest.get(width) ?? 0, window.innerHeight, vv.height)
    tallest.set(width, full)
    const typing = document.activeElement?.matches('input, textarea') ?? false
    root.style.setProperty('--vvh', `${vv.height}px`)
    root.style.setProperty('--vvt', `${Math.max(0, vv.offsetTop)}px`)
    root.toggleAttribute('data-keyboard', typing && full - vv.height > 120)
  }
  vv.addEventListener('resize', update)
  vv.addEventListener('scroll', update)
  document.addEventListener('focusin', update)
  document.addEventListener('focusout', () => setTimeout(update, 50))
  update()
}
