import { MenuLabel } from '@/components/Menu'
import { useEditorStore } from '@/store/editorStore'
import { cn } from '@/utils/cn'
import { themes, type Theme } from '../engine/themes'

function ThemeThumb({ theme }: { theme: Theme }) {
  const p = theme.palette
  return (
    <svg viewBox="0 0 120 64" className="block h-16 w-full" style={{ background: theme.canvas }} aria-hidden="true">
      <g fill="none" strokeLinecap="round">
        <path d="M60 32C48 32 46 14 30 14" stroke={p[0]} strokeWidth="4" />
        <path d="M60 32C48 32 46 50 30 50" stroke={p[1]} strokeWidth="4" />
        <path d="M60 32C72 32 74 14 90 14" stroke={p[2]} strokeWidth="4" />
        <path d="M60 32C72 32 74 50 90 50" stroke={p[3 % p.length]} strokeWidth="4" />
      </g>
      <rect x="45" y="23" width="30" height="18" rx="9" fill={theme.rootFill} />
      {[
        [14, 8, p[0]],
        [14, 44, p[1]],
        [94, 8, p[2]],
        [94, 44, p[3 % p.length]],
      ].map(([x, y, c], i) => (
        <rect key={i} x={x as number} y={y as number} width="16" height="12" rx="4" fill={c as string} />
      ))}
    </svg>
  )
}

export function ThemesMenu({ onDone }: { onDone?: () => void }) {
  const themeId = useEditorStore((s) => s.map?.themeId)
  const setTheme = useEditorStore((s) => s.setTheme)
  return (
    <div className="w-[min(320px,100vw)] p-2" role="radiogroup" aria-label="Theme">
      <MenuLabel>Themes</MenuLabel>
      <div className="grid grid-cols-2 gap-2 p-1">
        {themes.map((t) => {
          const on = themeId === t.id
          return (
            <button
              key={t.id}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => {
                setTheme(t.id)
                onDone?.()
              }}
              className={cn('overflow-hidden rounded-md text-left transition-shadow duration-[120ms]', on ? 'shadow-[0_0_0_2px_var(--mm-brand)]' : 'shadow-[0_0_0_1px_var(--mm-border)] hover:shadow-[0_0_0_1px_var(--mm-border-strong)]')}
            >
              <ThemeThumb theme={t} />
              <span className={cn('block px-2.5 py-1.5 text-xs font-semibold', on ? 'bg-brand-50 text-brand' : 'bg-surface text-ink')}>{t.name}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
