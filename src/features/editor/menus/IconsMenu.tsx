import { useState } from 'react'
import { Button } from '@/components/Button'
import { useEditorStore } from '@/store/editorStore'
import { cn } from '@/utils/cn'
import { emojiGroups, lucideIcons } from '../icons'

type Tab = 'emoji' | 'icons'

export function IconsMenu({ onDone }: { onDone: () => void }) {
  const [tab, setTab] = useState<Tab>('emoji')
  const setIcon = useEditorStore((s) => s.setIcon)
  const current = useEditorStore((s) => (s.selectedId && s.map ? s.map.nodes[s.selectedId]?.icon : undefined))
  const pick = (kind: 'emoji' | 'lucide', value: string) => {
    setIcon({ kind, value })
    onDone()
  }
  return (
    <div className="w-[min(312px,100vw)] p-2">
      <div role="tablist" aria-label="Icon type" className="mb-2 flex rounded-md bg-surface-1 p-0.5">
        {(['emoji', 'icons'] as const).map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={cn('h-8 flex-1 rounded-sm text-sm font-semibold transition-colors duration-[120ms]', tab === t ? 'bg-surface text-brand shadow-sm' : 'text-ink-2 hover:text-ink')}
          >
            {t === 'emoji' ? 'Emoji' : 'Icons'}
          </button>
        ))}
      </div>
      <div className="max-h-[260px] overflow-y-auto pr-1" role="tabpanel">
        {tab === 'emoji' ? (
          emojiGroups.map((g) => (
            <section key={g.label} className="mb-2">
              <h3 className="m-0 px-1 pb-1 text-2xs font-semibold tracking-wide text-ink-3 uppercase">{g.label}</h3>
              <div className="grid grid-cols-6 gap-0.5">
                {g.items.map((e) => (
                  <button
                    key={e}
                    type="button"
                    aria-label={`Emoji ${e}`}
                    onClick={() => pick('emoji', e)}
                    className={cn('emoji flex size-[42px] items-center justify-center rounded-sm text-[22px] transition-colors duration-[120ms] hover:bg-surface-1', current?.kind === 'emoji' && current.value === e && 'bg-brand-100')}
                  >
                    {e}
                  </button>
                ))}
              </div>
            </section>
          ))
        ) : (
          <div className="grid grid-cols-6 gap-0.5">
            {Object.entries(lucideIcons).map(([name, Cmp]) => (
              <button
                key={name}
                type="button"
                aria-label={name}
                title={name}
                onClick={() => pick('lucide', name)}
                className={cn('flex size-[42px] items-center justify-center rounded-sm text-ink transition-colors duration-[120ms] hover:bg-surface-1', current?.kind === 'lucide' && current.value === name && 'bg-brand-100 text-brand')}
              >
                <Cmp size={20} />
              </button>
            ))}
          </div>
        )}
      </div>
      {current && (
        <div className="mt-1 border-t border-line pt-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setIcon(null)
              onDone()
            }}
          >
            Remove icon
          </Button>
        </div>
      )}
    </div>
  )
}
