/**
 * Checklists live only in Markdown. Parsing with the same GFM grammar used for
 * display keeps counts, rendering and toggles in agreement, and means
 * checkbox-like text inside code is never mistaken for a task.
 */
import remarkGfm from 'remark-gfm'
import remarkParse from 'remark-parse'
import { unified } from 'unified'

interface Node {
  type: string
  checked?: boolean | null
  children?: Node[]
  position?: { start: { offset?: number } }
}

interface Task {
  checked: boolean
  offset: number
}

const parser = unified().use(remarkParse).use(remarkGfm)

const tasksIn = (markdown: string): Task[] => {
  if (!/\[[ \txX]\]/.test(markdown)) return []
  const tasks: Task[] = []
  const walk = (node: Node) => {
    if (node.type === 'listItem' && typeof node.checked === 'boolean') {
      tasks.push({ checked: node.checked, offset: node.position?.start.offset ?? 0 })
    }
    node.children?.forEach(walk)
  }
  walk(parser.parse(markdown) as Node)
  return tasks
}

export interface ChecklistCount {
  done: number
  total: number
}

const cache = new Map<string, ChecklistCount>()

export const checklistCount = (markdown: string): ChecklistCount => {
  const hit = cache.get(markdown)
  if (hit) return hit
  const tasks = tasksIn(markdown)
  const count = { done: tasks.filter((t) => t.checked).length, total: tasks.length }
  if (cache.size > 500) cache.clear()
  cache.set(markdown, count)
  return count
}

/** Flips the nth task (document order), touching only its single marker character. */
export const toggleChecklistItem = (markdown: string, index: number): string => {
  const task = tasksIn(markdown)[index]
  if (!task) return markdown
  const bracket = markdown.indexOf('[', task.offset)
  return `${markdown.slice(0, bracket + 1)}${task.checked ? ' ' : 'x'}${markdown.slice(bracket + 2)}`
}
