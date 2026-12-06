import { cn } from '@/utils/cn'

/** Original Mindora mark (rounded square + radiating branches). */
export function LogoMark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" className="shrink-0">
      <rect width="32" height="32" rx="8" fill="var(--mm-brand)" />
      <g fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round">
        <path d="M16 16 8.5 9M16 16l8-7M16 16l-7 8M16 16l8 7" />
      </g>
      <circle cx="16" cy="16" r="4.2" fill="#fff" />
    </svg>
  )
}

export function Logo({ className, compact }: { className?: string; compact?: boolean }) {
  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      <LogoMark />
      {!compact && <span className="text-xl leading-none font-bold tracking-tight">Mindora</span>}
    </span>
  )
}
