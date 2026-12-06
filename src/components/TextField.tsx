import { forwardRef, useId, type InputHTMLAttributes, type SelectHTMLAttributes, type ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'
import { cn } from '@/utils/cn'

const control =
  'h-10 w-full rounded-md border border-line-strong bg-surface px-3 text-sm font-medium text-ink outline-none transition-shadow duration-[120ms] placeholder:text-ink-3 hover:border-ink-4 focus:border-brand focus:shadow-[0_0_0_3px_var(--mm-brand-ring)]'

interface FieldProps {
  label: string
  children: (id: string) => ReactNode
  hint?: string
}

function Field({ label, children, hint }: FieldProps) {
  const id = useId()
  return (
    <div className="mb-3 last:mb-0">
      <label htmlFor={id} className="mb-1.5 block text-xs font-semibold text-ink-2">
        {label}
      </label>
      {children(id)}
      {hint && <p className="m-0 mt-1 text-xs text-ink-3">{hint}</p>}
    </div>
  )
}

export const TextField = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string }>(function TextField({ label, hint, className, ...rest }, ref) {
  return <Field label={label} hint={hint}>{(id) => <input id={id} ref={ref} className={cn(control, className)} {...rest} />}</Field>
})

export function SelectField({ label, children, className, ...rest }: SelectHTMLAttributes<HTMLSelectElement> & { label: string }) {
  return (
    <Field label={label}>
      {(id) => (
        <div className="relative">
          <select id={id} className={cn(control, 'appearance-none pr-9', className)} {...rest}>
            {children}
          </select>
          <ChevronDown size={16} className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-ink-3" />
        </div>
      )}
    </Field>
  )
}
