/** Kept in localStorage, not IndexedDB: it must be known before the first paint. */
const THEME_KEY = 'sprintlane:theme'

export type Theme = 'system' | 'light' | 'dark'

export const readTheme = (): Theme => {
  try {
    const t = localStorage.getItem(THEME_KEY)
    return t === 'light' || t === 'dark' ? t : 'system'
  } catch {
    return 'system'
  }
}

export const applyTheme = (theme: Theme) => {
  const root = document.documentElement
  if (theme === 'system') delete root.dataset.theme
  else root.dataset.theme = theme
  // The header's leading colour, so the status bar continues it. Also in index.html.
  for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
    const scheme = theme === 'system' ? meta.dataset.scheme : theme
    meta.content = scheme === 'dark' ? '#172C5A' : '#153484'
  }
}

export const saveTheme = (theme: Theme) => {
  applyTheme(theme)
  try {
    localStorage.setItem(THEME_KEY, theme)
  } catch {
    // Appearance still applies for this visit.
  }
}
