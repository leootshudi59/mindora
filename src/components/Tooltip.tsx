import { cloneElement, useEffect, useRef, useState, type ReactElement, type Ref } from 'react'
import { createPortal } from 'react-dom'
import { useCoarsePointer } from '@/hooks/useMediaQuery'

interface Props {
  label: string
  shortcut?: string
  side?: 'top' | 'bottom' | 'left' | 'right'
  children: ReactElement<Record<string, unknown>>
  disabled?: boolean
}

/** Dark, compact tooltip shown after a short delay on hover / keyboard focus. */
export function Tooltip({ label, shortcut, side = 'bottom', children, disabled }: Props) {
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const el = useRef<HTMLElement | null>(null)
  const coarse = useCoarsePointer()

  useEffect(() => () => clearTimeout(timer.current), [])

  const show = () => {
    if (disabled || coarse || !el.current) return
    clearTimeout(timer.current)
    timer.current = setTimeout(() => {
      const r = el.current?.getBoundingClientRect()
      if (!r) return
      const gap = 8
      if (side === 'bottom') setPos({ x: r.left + r.width / 2, y: r.bottom + gap })
      else if (side === 'top') setPos({ x: r.left + r.width / 2, y: r.top - gap })
      else if (side === 'left') setPos({ x: r.left - gap, y: r.top + r.height / 2 })
      else setPos({ x: r.right + gap, y: r.top + r.height / 2 })
    }, 350)
  }
  const hide = () => {
    clearTimeout(timer.current)
    setPos(null)
  }

  const childProps = children.props as { onMouseEnter?: (e: unknown) => void; onMouseLeave?: (e: unknown) => void; onFocus?: (e: unknown) => void; onBlur?: (e: unknown) => void; onPointerDown?: (e: unknown) => void }
  // keep the child's own ref (callers such as menus need the element) next to the tooltip's
  const childRef = (children.props as { ref?: Ref<HTMLElement> }).ref
  const trigger = cloneElement(children, {
    ref: (node: HTMLElement | null) => {
      el.current = node
      if (typeof childRef === 'function') childRef(node)
      else if (childRef) (childRef as { current: HTMLElement | null }).current = node
    },
    onMouseEnter: (e: unknown) => {
      childProps.onMouseEnter?.(e)
      show()
    },
    onMouseLeave: (e: unknown) => {
      childProps.onMouseLeave?.(e)
      hide()
    },
    onFocus: (e: unknown) => {
      childProps.onFocus?.(e)
      // only keyboard focus shows the tooltip — a mouse click must not bring it back
      if ((e as { target: HTMLElement }).target.matches?.(':focus-visible')) show()
    },
    onBlur: (e: unknown) => {
      childProps.onBlur?.(e)
      hide()
    },
    onPointerDown: (e: unknown) => {
      childProps.onPointerDown?.(e)
      hide()
    },
  })

  const transform =
    side === 'bottom' ? 'translate(-50%, 0)' : side === 'top' ? 'translate(-50%, -100%)' : side === 'left' ? 'translate(-100%, -50%)' : 'translate(0, -50%)'

  return (
    <>
      {trigger}
      {pos &&
        createPortal(
          <div
            role="tooltip"
            className="mm-fade pointer-events-none fixed rounded-sm bg-ink px-2 py-1.5 text-xs font-medium leading-none whitespace-nowrap text-white"
            style={{ left: pos.x, top: pos.y, transform, zIndex: 'var(--mm-z-tooltip)' as unknown as number }}
          >
            {label}
            {shortcut && <span className="ml-2 text-ink-4">{shortcut}</span>}
          </div>,
          document.body,
        )}
    </>
  )
}
