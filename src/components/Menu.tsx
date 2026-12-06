import { useRef, type KeyboardEvent, type ReactNode } from 'react'
import { Check } from 'lucide-react'
import { cn } from '@/utils/cn'

export function MenuList({ children, className, label }: { children: ReactNode; className?: string; label?: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Home' && e.key !== 'End') return
    const items = Array.from(ref.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]:not(:disabled)') ?? [])
    if (!items.length) return
    e.preventDefault()
    const i = items.indexOf(document.activeElement as HTMLElement)
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : e.key === 'ArrowDown' ? (i + 1) % items.length : (i - 1 + items.length) % items.length
    items[next]?.focus()
  }
  return (
    <div ref={ref} role="menu" aria-label={label} onKeyDown={onKeyDown} className={cn('flex min-w-[220px] flex-col p-1.5', className)}>
      {children}
    </div>
  )
}

interface ItemProps {
  icon?: ReactNode
  label: string
  shortcut?: string
  onClick?: () => void
  danger?: boolean
  disabled?: boolean
  checked?: boolean
  /** radio / checkbox semantics */
  role?: 'menuitem' | 'menuitemradio' | 'menuitemcheckbox'
  trailing?: ReactNode
  autoFocus?: boolean
}

export function MenuItem({ icon, label, shortcut, onClick, danger, disabled, checked, role = 'menuitem', trailing, autoFocus }: ItemProps) {
  return (
    <button
      type="button"
      role={role}
      aria-checked={role === 'menuitem' ? undefined : !!checked}
      className="mm-menu-item"
      data-danger={danger ? 'true' : undefined}
      disabled={disabled}
      autoFocus={autoFocus}
      onClick={onClick}
    >
      {icon && <span className="flex size-5 shrink-0 items-center justify-center text-ink-2 [[data-danger=true]_&]:text-danger [[aria-checked=true]_&]:text-brand">{icon}</span>}
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {shortcut && <span className="ml-3 text-xs font-medium text-ink-3">{shortcut}</span>}
      {trailing}
      {checked && role !== 'menuitem' && !trailing && <Check size={16} strokeWidth={2.25} />}
    </button>
  )
}

export function MenuSeparator() {
  return <div role="separator" className="my-1.5 h-px bg-line" />
}

export function MenuLabel({ children }: { children: ReactNode }) {
  return <div className="px-3 pt-2 pb-1 text-2xs font-semibold tracking-wide text-ink-3 uppercase">{children}</div>
}
