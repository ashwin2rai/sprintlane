import { serializeWorkspace } from '../domain/validate'
import type { Workspace } from '../domain/types'

export const downloadText = (text: string, filename: string) => {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

const localDate = () => {
  const d = new Date()
  const two = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`
}

export const exportWorkspace = (ws: Workspace) =>
  downloadText(serializeWorkspace(ws), `sprintlane-backup-${localDate()}.json`)
