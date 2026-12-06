import { forwardRef, type InputHTMLAttributes } from 'react'
import { Search, X } from 'lucide-react'
import { cn } from '@/utils/cn'

interface Props extends Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'value'> {
  value: string
  onChange: (value: string) => void
  wrapperClassName?: string
}

export const SearchInput = forwardRef<HTMLInputElement, Props>(function SearchInput({ value, onChange, className, wrapperClassName, placeholder = 'Search', ...rest }, ref) {
  return (
    <div className={cn('group relative flex h-10 items-center rounded-md bg-surface-1 transition-shadow duration-[120ms] focus-within:bg-surface focus-within:shadow-[0_0_0_2px_var(--mm-brand)]', wrapperClassName)}>
      <Search size={18} className="pointer-events-none ml-3 shrink-0 text-ink-3" />
      <input
        ref={ref}
        type="search"
        value={value}
        placeholder={placeholder}
        aria-label={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className={cn('h-full min-w-0 flex-1 appearance-none bg-transparent px-2.5 text-sm font-medium outline-none placeholder:text-ink-3 [&::-webkit-search-cancel-button]:hidden', className)}
        {...rest}
      />
      {value && (
        <button type="button" aria-label="Clear search" className="mr-1.5 flex size-7 items-center justify-center rounded-sm text-ink-3 hover:bg-surface-2" onClick={() => onChange('')}>
          <X size={16} />
        </button>
      )}
    </div>
  )
})
