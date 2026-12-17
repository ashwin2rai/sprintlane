import { useEffect, useId, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { Icon } from './icons'

interface Props {
  title: string
  /** Hide the visible heading when the content supplies its own. */
  titleHidden?: boolean
  tall?: boolean
  actions?: ReactNode
  onClose(): void
  children: ReactNode
}

/** A bottom sheet. Drag or tap its handle to expand; pull down to dismiss. */
export const Sheet = ({ title, titleHidden, tall, actions, onClose, children }: Props) => {
  const headingId = useId()
  const panel = useRef<HTMLDivElement>(null)
  const [expanded, setExpanded] = useState(false)
  const [pull, setPull] = useState<number | null>(null)
  const start = useRef<number | null>(null)

  // Focus the sheet, not a field: opening details must not raise the keyboard.
  useEffect(() => {
    const el = panel.current
    if (el && !el.contains(document.activeElement)) el.focus({ preventScroll: true })
  }, [])

  const down = (e: PointerEvent) => {
    start.current = e.clientY
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  const move = (e: PointerEvent) => {
    if (start.current !== null) setPull(Math.max(-60, e.clientY - start.current))
  }
  const up = (e: PointerEvent) => {
    if (start.current === null) return
    const distance = e.clientY - start.current
    start.current = null
    setPull(null)
    if (distance > 90) onClose()
    else if (distance < -30) setExpanded(true)
    else if (distance > 30) setExpanded(false)
    else setExpanded((v) => !v)
  }
  const abort = () => {
    start.current = null
    setPull(null)
  }

  return (
    <div className="sheet-layer">
      <div className="scrim" onClick={onClose} />
      <div
        ref={panel}
        className={`sheet${tall ? ' tall' : ''}${expanded ? ' expanded' : ''}`}
        style={pull === null ? undefined : { transform: `translateY(${Math.max(0, pull)}px)` }}
        role="dialog"
        aria-modal="true"
        aria-labelledby={headingId}
        tabIndex={-1}
        onKeyDown={(e) => {
          if (e.key !== 'Escape' || e.nativeEvent.isComposing) return
          e.stopPropagation()
          onClose()
        }}
      >
        <div
          className="sheet-handle"
          aria-hidden="true"
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={abort}
        />
        <div className="sheet-head">
          <h2 id={headingId} className={titleHidden ? 'sr-only' : ''}>
            {title}
          </h2>
          <span className="spacer" />
          {actions}
          <button className="icon-button" aria-label="Close" onClick={onClose}>
            <Icon name="close" />
          </button>
        </div>
        <div className="sheet-body">{children}</div>
      </div>
    </div>
  )
}
