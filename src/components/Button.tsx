import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { cn } from '@/utils/cn'

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger'
type Size = 'sm' | 'md' | 'lg'

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  size?: Size
  icon?: ReactNode
  iconRight?: ReactNode
  block?: boolean
}

const variants: Record<Variant, string> = {
  primary: 'bg-brand text-white hover:bg-brand-hover active:bg-brand-press disabled:bg-brand-100 disabled:text-ink-3',
  secondary: 'bg-surface text-ink border border-line-strong hover:bg-surface-1 active:bg-surface-2 disabled:text-ink-4',
  ghost: 'bg-transparent text-ink hover:bg-surface-1 active:bg-surface-2 disabled:text-ink-4',
  danger: 'bg-danger text-white hover:brightness-95 active:brightness-90 disabled:opacity-50',
}
const sizes: Record<Size, string> = {
  sm: 'h-7 px-2.5 text-xs gap-1.5 rounded-sm',
  md: 'h-9 px-3 text-sm gap-2 rounded-md', // 36px × 8px radius — measured on mindmeister.com
  lg: 'h-10 px-4 text-base gap-2 rounded-md',
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', size = 'md', icon, iconRight, block, className, children, type = 'button', ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      className={cn(
        'inline-flex shrink-0 items-center justify-center whitespace-nowrap font-semibold transition-colors duration-[120ms] ease-mm select-none',
        variants[variant],
        sizes[size],
        block && 'w-full',
        className,
      )}
      {...rest}
    >
      {icon}
      {children}
      {iconRight}
    </button>
  )
})
