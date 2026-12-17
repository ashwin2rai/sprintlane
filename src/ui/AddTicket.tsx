import { useRef, useState, type KeyboardEvent } from 'react'
import { flushSync } from 'react-dom'
import { createTicket } from '../domain/operations'
import { useUi } from './context'
import { Icon } from './icons'

/** + → title → Enter. Identical on the board and in every Planning list. */
export const AddTicket = ({ sprintId, listName }: { sprintId: string | null; listName: string }) => {
  const { store } = useUi()
  const [open, setOpen] = useState(false)
  const [title, setTitle] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const composing = useRef(false)

  const reveal = () => input.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' })

  const start = () => {
    // Focus inside the tap itself, or iOS will not raise the keyboard.
    flushSync(() => setOpen(true))
    input.current?.focus({ preventScroll: true })
    reveal()
    setTimeout(reveal, 350) // again once the keyboard has settled
  }
  const submit = () => {
    if (!title.trim()) return
    let created = false
    flushSync(() => {
      created = store.commit(
        'Ticket added',
        (ws, ctx) => createTicket(ws, { title, sprintId }, ctx),
        { quiet: true },
      )
      if (created) setTitle('')
    })
    reveal()
  }
  const dismiss = () => {
    setTitle('')
    setOpen(false)
  }
  const onKeyDown = (e: KeyboardEvent) => {
    // keyCode 229 covers Safari, which ends composition just before this event.
    const imeEnter = e.nativeEvent.isComposing || e.keyCode === 229
    if (imeEnter) return
    if (e.key === 'Enter') {
      e.preventDefault()
      if (!e.repeat) submit()
    } else if (e.key === 'Escape') {
      e.stopPropagation()
      dismiss()
    }
  }

  if (!open) {
    return (
      <button className="add-ticket" aria-label={`Add ticket to ${listName}`} onClick={start}>
        <Icon name="plus" size={20} />
        <span>Add ticket</span>
      </button>
    )
  }
  return (
    <form
      className="add-form"
      onSubmit={(e) => {
        e.preventDefault()
        if (!composing.current) submit()
      }}
    >
      <input
        ref={input}
        value={title}
        aria-label={`New ticket title for ${listName}`}
        placeholder="Ticket title"
        enterKeyHint="done"
        autoComplete="off"
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={onKeyDown}
        onCompositionStart={() => (composing.current = true)}
        onCompositionEnd={() => (composing.current = false)}
        onBlur={() => {
          if (!title.trim()) dismiss()
        }}
      />
      {title && (
        <button
          type="button"
          className="icon-button"
          aria-label="Discard draft"
          onClick={dismiss}
        >
          <Icon name="close" size={18} />
        </button>
      )}
    </form>
  )
}
