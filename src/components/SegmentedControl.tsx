import type { ReactNode } from 'react'
import { cn } from '@/utils/cn'
import { Tooltip } from './Tooltip'

interface Option<T extends string> {
  value: T
  label: string
  icon: ReactNode
}

interface Props<T extends string> {
  value: T
  onChange: (v: T) => void
  options: Option<T>[]
  label: string
  size?: 'sm' | 'md'
}

/** Icon-only toggle group (grid/list, map/outline …). */
export function SegmentedControl<T extends string>({ value, onChange, options, label, size = 'md' }: Props<T>) {
  const h = size === 'sm' ? 'size-7' : 'size-8'
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-md bg-surface-1 p-0.5">
      {options.map((o) => (
        <Tooltip key={o.value} label={o.label}>
          <button
            type="button"
            role="radio"
            aria-checked={value === o.value}
            aria-label={o.label}
            onClick={() => onChange(o.value)}
            className={cn('flex items-center justify-center rounded-sm transition-colors duration-[120ms]', h, value === o.value ? 'bg-surface text-brand shadow-sm' : 'text-ink-2 hover:text-ink')}
          >
            {o.icon}
          </button>
        </Tooltip>
      ))}
    </div>
  )
}
