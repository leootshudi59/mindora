import { useEffect, useState } from 'react'
import { AlertTriangle, Check, Loader2 } from 'lucide-react'
import { useBreakpoint } from '@/hooks/useMediaQuery'
import { retrySave, useSaveStore } from '@/store/autosave'
import { cn } from '@/utils/cn'

/**
 * Discreet save status: "Saved on this device" fades out a moment after each save,
 * "Saving…" / "Unsaved changes" are shown while work is pending, and a failure is shown
 * prominently with a retry button (the latest version stays in memory meanwhile).
 */
export function SaveIndicator() {
  const status = useSaveStore((s) => s.status)
  const error = useSaveStore((s) => s.error)
  const bp = useBreakpoint()
  const [faded, setFaded] = useState(false)

  useEffect(() => {
    setFaded(false)
    if (status !== 'saved') return
    const t = setTimeout(() => setFaded(true), 2200)
    return () => clearTimeout(t)
  }, [status])

  const phone = bp === 'phone'
  const pos = phone ? 'top-[calc(124px+env(safe-area-inset-top))] left-4' : 'bottom-4 left-4'

  if (status === 'error') {
    return (
      <div className={cn('mm-float absolute flex items-center gap-2 py-1.5 pr-1.5 pl-3 text-sm font-medium text-danger', pos)} style={{ zIndex: 'var(--mm-z-controls)' as unknown as number }} role="alert" data-testid="save-status" data-status="error">
        <AlertTriangle size={16} />
        <span className="max-w-[260px] truncate" title={error ?? undefined}>
          Not saved
        </span>
        <button type="button" className="rounded-sm px-2 py-1 text-brand hover:bg-brand-50" onClick={() => void retrySave()}>
          Retry
        </button>
      </div>
    )
  }

  const label = status === 'saved' ? 'Saved on this device' : status === 'saving' ? 'Saving…' : 'Unsaved changes'
  return (
    <div
      className={cn('pointer-events-none absolute flex items-center gap-1.5 text-xs font-medium text-ink-3 transition-opacity duration-300 select-none', pos, status === 'saved' && faded ? 'opacity-0' : 'opacity-100')}
      style={{ zIndex: 'var(--mm-z-controls)' as unknown as number }}
      role="status"
      aria-live="polite"
      data-testid="save-status"
      data-status={status}
    >
      {status === 'saved' ? <Check size={14} strokeWidth={2.5} /> : <Loader2 size={14} className={status === 'saving' ? 'animate-spin' : ''} />}
      {label}
    </div>
  )
}
