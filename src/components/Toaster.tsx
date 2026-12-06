import { useUiStore } from '@/store/uiStore'

export function Toaster() {
  const toasts = useUiStore((s) => s.toasts)
  const dismiss = useUiStore((s) => s.dismissToast)
  return (
    <div
      className="pointer-events-none fixed inset-x-0 bottom-4 flex flex-col items-center gap-2 px-4"
      style={{ zIndex: 'var(--mm-z-toast)' as unknown as number, paddingBottom: 'env(safe-area-inset-bottom)' }}
      aria-live="polite"
    >
      {toasts.map((t) => (
        <div key={t.id} className="pointer-events-auto flex min-h-10 items-center gap-4 rounded-md bg-ink py-2 pr-2 pl-4 text-sm font-medium text-white" style={{ animation: 'mm-toast var(--mm-dur) var(--mm-ease)', boxShadow: 'var(--mm-shadow-menu)' }}>
          <span>{t.message}</span>
          {t.actionLabel && (
            <button
              type="button"
              className="h-7 rounded-sm px-2.5 text-sm font-semibold text-[#9db4ff] hover:bg-white/10"
              onClick={() => {
                t.onAction?.()
                dismiss(t.id)
              }}
            >
              {t.actionLabel}
            </button>
          )}
        </div>
      ))}
    </div>
  )
}
