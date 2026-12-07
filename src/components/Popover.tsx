import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useBreakpoint } from '@/hooks/useMediaQuery'
import { cn } from '@/utils/cn'

export type Placement = 'bottom-start' | 'bottom-end' | 'bottom' | 'top-start' | 'top-end' | 'top' | 'right-start' | 'left-start'
export type Anchor = HTMLElement | { x: number; y: number } | null

interface Props {
  open: boolean
  onClose: () => void
  anchor: Anchor
  placement?: Placement
  offset?: number
  className?: string
  style?: CSSProperties
  /** Render as a bottom sheet on phones. */
  sheet?: boolean
  role?: string
  label?: string
  /** Do not close when clicking inside these elements (besides the anchor). */
  children: ReactNode
}

const MARGIN = 8

/**
 * Floating surface rendered in a portal, positioned next to an anchor
 * element (or an {x,y} point for context menus), flipped / clamped to the viewport.
 */
export function Popover({ open, onClose, anchor, placement = 'bottom-start', offset = 6, className, style, sheet, role = 'dialog', label, children }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ left: number; top: number; origin: string } | null>(null)
  const bp = useBreakpoint()
  const asSheet = !!sheet && bp === 'phone'

  // Runs after every render on purpose: the popover is re-measured (content, viewport) and only updates state when its position really changed.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    if (!open || asSheet || !anchor || !ref.current) return
    const pop = ref.current.getBoundingClientRect()
    const a = anchor instanceof HTMLElement ? anchor.getBoundingClientRect() : { left: anchor.x, right: anchor.x, top: anchor.y, bottom: anchor.y, width: 0, height: 0 }
    const vw = window.innerWidth
    const vh = window.innerHeight
    let [side, align] = placement.split('-') as [string, string | undefined]
    // A pointer position (context menu) opens like a native menu: top-left corner at the cursor.
    if (!(anchor instanceof HTMLElement) && side !== 'top' && side !== 'left') align = 'start'
    let left = 0
    let top = 0
    if (side === 'bottom' || side === 'top') {
      if (side === 'bottom' && a.bottom + offset + pop.height > vh - MARGIN && a.top - offset - pop.height >= MARGIN) side = 'top'
      else if (side === 'top' && a.top - offset - pop.height < MARGIN && a.bottom + offset + pop.height <= vh - MARGIN) side = 'bottom'
      top = side === 'bottom' ? a.bottom + offset : a.top - offset - pop.height
      left = align === 'end' ? a.right - pop.width : align === 'start' ? a.left : a.left + a.width / 2 - pop.width / 2
    } else {
      if (side === 'right' && a.right + offset + pop.width > vw - MARGIN && a.left - offset - pop.width >= MARGIN) side = 'left'
      left = side === 'right' ? a.right + offset : a.left - offset - pop.width
      top = a.top
    }
    left = Math.min(Math.max(MARGIN, left), Math.max(MARGIN, vw - pop.width - MARGIN))
    top = Math.min(Math.max(MARGIN, top), Math.max(MARGIN, vh - pop.height - MARGIN))
    const origin = `${side === 'top' ? 'bottom' : 'top'} ${align === 'end' ? 'right' : 'left'}`
    setPos((p) => (p && p.left === left && p.top === top && p.origin === origin ? p : { left, top, origin }))
  })

  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node
      if (ref.current?.contains(t)) return
      if (anchor instanceof HTMLElement && anchor.contains(t)) return
      onClose()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onClose()
      }
    }
    const onResize = () => onClose()
    document.addEventListener('pointerdown', onDown, true)
    document.addEventListener('keydown', onKey, true)
    window.addEventListener('resize', onResize)
    return () => {
      document.removeEventListener('pointerdown', onDown, true)
      document.removeEventListener('keydown', onKey, true)
      window.removeEventListener('resize', onResize)
    }
  }, [open, anchor, onClose])

  useEffect(() => {
    if (!open) setPos(null)
  }, [open])

  if (!open) return null

  if (asSheet) {
    return createPortal(
      <div className="fixed inset-0" style={{ zIndex: 'var(--mm-z-dropdown)' as unknown as number }}>
        <div className="mm-fade absolute inset-0" style={{ background: 'var(--mm-scrim)' }} onPointerDown={onClose} />
        <div
          ref={ref}
          role={role}
          aria-label={label}
          className={cn('mm-sheet absolute inset-x-0 bottom-0 max-h-[75dvh] overflow-y-auto rounded-t-xl bg-surface pb-[env(safe-area-inset-bottom)]', className)}
          style={{ boxShadow: 'var(--mm-shadow-dialog)' }}
        >
          <div className="mx-auto mt-2 mb-1 h-1 w-9 rounded-full bg-line-strong" />
          {children}
        </div>
      </div>,
      document.body,
    )
  }

  return createPortal(
    <div
      ref={ref}
      role={role}
      aria-label={label}
      className={cn('mm-pop mm-menu-surface fixed', className)}
      style={{
        left: pos?.left ?? 0,
        top: pos?.top ?? 0,
        visibility: pos ? 'visible' : 'hidden',
        zIndex: 'var(--mm-z-dropdown)' as unknown as number,
        ['--mm-origin' as string]: pos?.origin ?? 'top left',
        ...style,
      }}
    >
      {children}
    </div>,
    document.body,
  )
}
