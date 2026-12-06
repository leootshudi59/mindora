import type { BranchLayout, MindMapLayout } from '@/types'
import { MenuLabel } from '@/components/Menu'
import { useEditorStore } from '@/store/editorStore'
import { cn } from '@/utils/cn'

interface Option {
  value: MindMapLayout
  label: string
  hint: string
  diagram: React.ReactNode
}

const stroke = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round' as const }

const OPTIONS: Option[] = [
  {
    value: 'map',
    label: 'Map',
    hint: 'Branches on both sides',
    diagram: (
      <svg viewBox="0 0 56 36" width="56" height="36" {...stroke}>
        <rect x="21" y="13" width="14" height="10" rx="3" fill="currentColor" stroke="none" />
        <path d="M21 18C14 18 14 8 7 8M21 18C14 18 14 28 7 28M35 18C42 18 42 8 49 8M35 18C42 18 42 28 49 28" />
      </svg>
    ),
  },
  {
    value: 'right',
    label: 'Right map',
    hint: 'All branches to the right',
    diagram: (
      <svg viewBox="0 0 56 36" width="56" height="36" {...stroke}>
        <rect x="6" y="13" width="14" height="10" rx="3" fill="currentColor" stroke="none" />
        <path d="M20 18C30 18 28 7 38 7M20 18H38M20 18C30 18 28 29 38 29M38 7h12M38 18h12M38 29h12" />
      </svg>
    ),
  },
  {
    value: 'left',
    label: 'Left map',
    hint: 'All branches to the left',
    diagram: (
      <svg viewBox="0 0 56 36" width="56" height="36" {...stroke}>
        <rect x="36" y="13" width="14" height="10" rx="3" fill="currentColor" stroke="none" />
        <path d="M36 18C26 18 28 7 18 7M36 18H18M36 18C26 18 28 29 18 29M18 7H6M18 18H6M18 29H6" />
      </svg>
    ),
  },
  {
    value: 'org',
    label: 'Org chart',
    hint: 'Top-down hierarchy',
    diagram: (
      <svg viewBox="0 0 56 36" width="56" height="36" {...stroke}>
        <rect x="21" y="3" width="14" height="9" rx="3" fill="currentColor" stroke="none" />
        <path d="M28 12V18M10 18H46M10 18V24M28 18V24M46 18V24" />
        <rect x="4" y="24" width="12" height="8" rx="2.5" />
        <rect x="22" y="24" width="12" height="8" rx="2.5" />
        <rect x="40" y="24" width="12" height="8" rx="2.5" />
      </svg>
    ),
  },
  {
    value: 'list',
    label: 'List',
    hint: 'Indented list under each topic',
    diagram: (
      <svg viewBox="0 0 56 36" width="56" height="36" {...stroke}>
        <rect x="6" y="4" width="14" height="8" rx="2.5" fill="currentColor" stroke="none" />
        <path d="M11 12V30M11 19H24M11 30H24M24 19h22M24 30h16" />
      </svg>
    ),
  },
  {
    value: 'manual',
    label: 'Manual',
    hint: 'Drag topics wherever you want',
    diagram: (
      <svg viewBox="0 0 56 36" width="56" height="36" {...stroke}>
        <rect x="22" y="14" width="12" height="9" rx="3" fill="currentColor" stroke="none" />
        <path d="M22 18C16 18 14 10 9 8M34 20C40 22 44 28 49 29" strokeDasharray="3 3" />
        <rect x="3" y="3" width="10" height="7" rx="2" />
        <rect x="44" y="26" width="10" height="7" rx="2" />
      </svg>
    ),
  },
]

const BRANCH_OPTIONS = OPTIONS.filter((o) => o.value === 'right' || o.value === 'left' || o.value === 'org' || o.value === 'list')

/**
 * Layout picker.
 * - `scope="map"` (top-left button): the layout of the whole map.
 * - `scope="branch"` (floating toolbar, a topic other than the central one): the layout of that branch only.
 * Switching layout never deletes anything — manual positions and branch settings stay in the data.
 */
export function LayoutMenu({ onDone, scope = 'map' }: { onDone?: () => void; scope?: 'map' | 'branch' }) {
  const mapLayout = useEditorStore((s) => s.map?.layout)
  const selectedId = useEditorStore((s) => s.selectedId)
  const branchLayout = useEditorStore((s) => (s.selectedId ? s.map?.nodes[s.selectedId]?.layout : undefined))
  const setLayout = useEditorStore((s) => s.setLayout)
  const setBranchLayout = useEditorStore((s) => s.setBranchLayout)
  const branch = scope === 'branch' && !!selectedId
  const options = branch ? BRANCH_OPTIONS : OPTIONS
  const current = branch ? (branchLayout ?? 'inherit') : mapLayout
  return (
    <div className="w-[min(300px,100vw)] p-1.5" role="radiogroup" aria-label={branch ? 'Branch layout' : 'Map layout'}>
      <MenuLabel>{branch ? 'Layout of this branch' : 'Layout'}</MenuLabel>
      {branch && (
        <button
          type="button"
          role="radio"
          aria-checked={current === 'inherit'}
          className={cn('mb-0.5 flex w-full items-center rounded-sm px-3 py-2 text-left text-sm font-semibold transition-colors duration-[120ms]', current === 'inherit' ? 'bg-brand-50 text-brand' : 'text-ink hover:bg-surface-1')}
          onClick={() => {
            setBranchLayout(undefined)
            onDone?.()
          }}
        >
          Same as the map
        </button>
      )}
      {options.map((o) => {
        const on = current === o.value
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            className={cn('flex w-full items-center gap-3 rounded-sm p-2 text-left transition-colors duration-[120ms]', on ? 'bg-brand-50 text-brand' : 'text-ink hover:bg-surface-1')}
            onClick={() => {
              if (branch) setBranchLayout(o.value as BranchLayout)
              else setLayout(o.value)
              onDone?.()
            }}
          >
            <span className={cn('flex h-11 w-[72px] shrink-0 items-center justify-center rounded-sm border', on ? 'border-brand bg-surface' : 'border-line bg-surface text-ink-2')}>{o.diagram}</span>
            <span className="min-w-0">
              <span className="block text-sm leading-5 font-semibold">{o.label}</span>
              <span className={cn('block text-xs leading-4', on ? 'text-brand' : 'text-ink-3')}>{o.hint}</span>
            </span>
          </button>
        )
      })}
    </div>
  )
}
