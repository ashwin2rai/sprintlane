import { memo } from 'react'
import ReactMarkdown, { type Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'

interface HNode {
  type: string
  value?: string
  tagName?: string
  properties?: Record<string, unknown>
  children?: HNode[]
}

const textOf = (n: HNode): string => n.value ?? (n.children ?? []).map(textOf).join('')

/** Numbers task checkboxes in document order, matching toggleChecklistItem. */
const numberTasks = () => (tree: HNode) => {
  let index = 0
  const walk = (node: HNode, item: HNode | null) => {
    if (node.tagName === 'input' && node.properties) {
      node.properties.dataTask = String(index++)
      // The label is this item's own text, without nested lists.
      const own = (item?.children ?? []).filter((c) => c.tagName !== 'ul' && c.tagName !== 'ol')
      node.properties.ariaLabel = own.map(textOf).join('').trim() || 'Task'
    }
    const owner = node.tagName === 'li' ? node : item
    node.children?.forEach((c) => walk(c, owner))
  }
  walk(tree, null)
}

/**
 * Imported text is untrusted. react-markdown never emits raw HTML and drops
 * unsafe URL schemes; images become links so that opening a ticket cannot
 * contact another server.
 */
export const Markdown = memo(
  ({ source, onToggle }: { source: string; onToggle(index: number): void }) => {
    const components: Components = {
      a: ({ children, href }) => (
        <a href={href} target="_blank" rel="noopener noreferrer nofollow">
          {children}
        </a>
      ),
      img: ({ alt, src }) => (
        <a
          href={typeof src === 'string' ? src : undefined}
          target="_blank"
          rel="noopener noreferrer nofollow"
        >
          {alt || 'Image'}
        </a>
      ),
      input: ({ node, checked }) => (
        <span className="task-box">
          <input
            type="checkbox"
            checked={checked ?? false}
            aria-label={String(node?.properties.ariaLabel ?? 'Task')}
            onChange={() => onToggle(Number(node?.properties.dataTask))}
          />
        </span>
      ),
    }
    return (
      <div className="markdown">
        <ReactMarkdown
          remarkPlugins={[remarkGfm]}
          rehypePlugins={[numberTasks]}
          components={components}
        >
          {source}
        </ReactMarkdown>
      </div>
    )
  },
)
Markdown.displayName = 'Markdown'
