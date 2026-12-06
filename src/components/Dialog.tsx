import { useEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { useBreakpoint } from '@/hooks/useMediaQuery'
import { cn } from '@/utils/cn'
import { IconButton } from './IconButton'

interface Props {
  open: boolean
  onClose: () => void
  title: string
  description?: ReactNode
  children?: ReactNode
  footer?: ReactNode
  width?: number
  onSubmit?: () => void
}

/** Modal dialog — centred card on desktop/tablet, bottom sheet on phones. */
export function Dialog({ open, onClose, title, description, children, footer, width = 440, onSubmit }: Props) {
  const bp = useBreakpoint()
  const ref = useRef<HTMLFormElement>(null)

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onClose()
      }
    }
    document.addEventListener('keydown', onKey, true)
    const prev = document.activeElement as HTMLElement | null
    // focus first input, else the dialog itself
    requestAnimationFrame(() => {
      const first = ref.current?.querySelector<HTMLElement>('input, textarea, select')
      ;(first ?? ref.current)?.focus()
      if (first instanceof HTMLInputElement) first.select()
    })
    return () => {
      document.removeEventListener('keydown', onKey, true)
      prev?.focus?.()
    }
  }, [open, onClose])

  if (!open) return null
  const phone = bp === 'phone'
  return createPortal(
    <div className={cn('fixed inset-0 flex', phone ? 'items-end' : 'items-center justify-center p-4')} style={{ zIndex: 'var(--mm-z-modal)' as unknown as number }}>
      <div className="mm-fade absolute inset-0" style={{ background: 'var(--mm-scrim)' }} onPointerDown={onClose} />
      <form
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onSubmit={(e) => {
          e.preventDefault()
          onSubmit?.()
        }}
        className={cn('relative flex max-h-[90dvh] w-full flex-col bg-surface', phone ? 'mm-sheet rounded-t-xl pb-[env(safe-area-inset-bottom)]' : 'mm-pop rounded-lg')}
        style={{ maxWidth: phone ? undefined : width, boxShadow: 'var(--mm-shadow-dialog)', ['--mm-origin' as string]: 'center' }}
      >
        <div className="flex items-start gap-3 px-6 pt-5 pb-1">
          <div className="min-w-0 flex-1">
            <h2 className="m-0 text-lg leading-7 font-bold">{title}</h2>
            {description && <p className="m-0 mt-1 text-sm text-ink-2">{description}</p>}
          </div>
          <IconButton label="Close" size="sm" onClick={onClose} className="-mr-2 -mt-0.5" noTooltip>
            <X size={18} />
          </IconButton>
        </div>
        {children && <div className="overflow-y-auto px-6 py-3">{children}</div>}
        {footer && <div className="flex justify-end gap-2 px-6 pt-2 pb-5">{footer}</div>}
      </form>
    </div>,
    document.body,
  )
}
