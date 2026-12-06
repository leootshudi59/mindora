import { Check } from 'lucide-react'
import { cn } from '@/utils/cn'
import { luminance } from '@/utils/color'

interface Props {
  color: string | null
  selected?: boolean
  label: string
  onClick: () => void
}

/** Round colour chip. `color = null` renders the "none / automatic" chip. */
export function Swatch({ color, selected, label, onClick }: Props) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={selected}
      title={label}
      onClick={onClick}
      className={cn('relative flex size-6 items-center justify-center rounded-full transition-transform duration-[120ms] hover:scale-110', selected && 'shadow-[0_0_0_2px_var(--mm-surface),0_0_0_4px_var(--mm-brand)]')}
      style={{ background: color ?? 'var(--mm-surface)', boxShadow: selected ? undefined : 'inset 0 0 0 1px rgba(31,30,48,0.16)' }}
    >
      {color === null ? (
        <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
          <path d="M5 19 19 5" stroke="#e0243b" strokeWidth="2" strokeLinecap="round" />
        </svg>
      ) : selected ? (
        <Check size={14} strokeWidth={3} color={luminance(color) > 0.5 ? '#1f1e30' : '#fff'} />
      ) : null}
    </button>
  )
}
