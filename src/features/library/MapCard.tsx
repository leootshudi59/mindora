import { memo, useRef } from 'react'
import { Link } from 'react-router-dom'
import { Check, MoreHorizontal, Star } from 'lucide-react'
import type { MindMap } from '@/types'
import { IconButton } from '@/components/IconButton'
import { useMenu } from '@/hooks/useMenu'
import { useSelectionStore } from '@/store/selectionStore'
import { cn } from '@/utils/cn'
import { relativeTime } from '@/utils/date'
import { useLibraryActions } from './LibraryActions'
import { MapMenu } from './MapMenu'
import { MapPreview } from './MapPreview'

interface Props {
  map: MindMap
  /** Name of the folder, shown under the title when set. */
  location?: string
}

const STAR = '#f19d00'

export const MapCard = memo(function MapCard({ map, location }: Props) {
  const actions = useLibraryActions()
  const menu = useMenu()
  const moreRef = useRef<HTMLButtonElement>(null)
  const trashed = map.trashedAt !== null
  const selected = useSelectionStore((s) => s.ids.includes(map.id))
  const selecting = useSelectionStore((s) => s.ids.length > 0)
  const select = (e: { shiftKey: boolean }) => {
    const st = useSelectionStore.getState()
    if (e.shiftKey) st.range(map.id)
    else st.toggle(map.id)
  }
  const stamp = trashed ? `Deleted ${relativeTime(map.trashedAt!)}` : `Edited ${relativeTime(map.updatedAt)}`

  const body = (
    <>
      <div className="aspect-[16/10] overflow-hidden border-b border-line">
        <MapPreview map={map} className={cn('size-full', trashed && 'opacity-60')} />
      </div>
      <div className="px-3.5 pt-3 pb-3.5">
        <div className="truncate text-sm leading-5 font-semibold">{map.title}</div>
        <div className="mt-0.5 flex flex-col text-xs leading-4 text-ink-3 sm:flex-row sm:items-center sm:gap-1.5">
          <span className="truncate">{stamp}</span>
          {location && (
            <>
              <span aria-hidden="true" className="hidden sm:inline">·</span>
              <span className="truncate">{location}</span>
            </>
          )}
        </div>
      </div>
    </>
  )

  return (
    <div
      data-selected={selected ? 'true' : undefined}
      className={cn('group relative rounded-md bg-surface shadow-card transition-shadow duration-[180ms] ease-mm hover:shadow-[var(--mm-shadow-card-hover)] focus-within:shadow-[var(--mm-shadow-card-hover)]', selected && 'shadow-[0_0_0_2px_var(--mm-brand)] hover:shadow-[0_0_0_2px_var(--mm-brand)]')}
      onContextMenu={(e) => {
        e.preventDefault()
        menu.openAt(e.clientX, e.clientY)
      }}
    >
      {trashed ? (
        <button type="button" className="block w-full overflow-hidden rounded-md text-left" onClick={(e) => (selecting || e.shiftKey || e.metaKey || e.ctrlKey ? select(e) : menu.openFrom(moreRef.current!))} aria-label={`${map.title} — actions`}>
          {body}
        </button>
      ) : (
        <Link
          to={`/map/${map.id}`}
          className="block overflow-hidden rounded-md"
          aria-label={`Open ${map.title}`}
          onClick={(e) => {
            // while a selection exists (or with a modifier key) a click selects instead of opening
            if (selecting || e.shiftKey || e.metaKey || e.ctrlKey) {
              e.preventDefault()
              select(e)
            }
          }}
        >
          {body}
        </Link>
      )}
      <div className="pointer-events-none absolute inset-x-0 top-0 aspect-[16/10]">
        <button
          type="button"
          role="checkbox"
          aria-checked={selected}
          aria-label={`Select ${map.title}`}
          onClick={(e) => select(e)}
          className={cn(
            'pointer-events-auto absolute bottom-2 left-2 flex size-[22px] items-center justify-center rounded-sm border-2 transition-opacity duration-[120ms]',
            selected ? 'border-brand bg-brand text-white opacity-100' : 'border-ink-3 bg-surface text-transparent hover:border-brand',
            !selected && !selecting && 'opacity-0 group-focus-within:opacity-100 group-hover:opacity-100',
          )}
        >
          <Check size={14} strokeWidth={3.25} />
        </button>
      </div>

      {!trashed && (
        <button
          type="button"
          aria-label={map.favorite ? 'Remove from Favorites' : 'Add to Favorites'}
          aria-pressed={map.favorite}
          onClick={() => actions.toggleFavorite(map)}
          className={cn(
            'absolute top-2 left-2 flex size-7 items-center justify-center rounded-sm bg-surface shadow-float transition-opacity duration-[120ms] hover:bg-surface-1',
            map.favorite ? 'opacity-100' : 'opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100',
          )}
          style={{ color: map.favorite ? STAR : 'var(--mm-ink-2)' }}
        >
          <Star size={16} fill={map.favorite ? 'currentColor' : 'none'} />
        </button>
      )}

      <div className={cn('absolute top-2 right-2 transition-opacity duration-[120ms]', menu.open ? 'opacity-100' : 'opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100')}>
        <IconButton ref={moreRef} label="More actions" size="sm" aria-haspopup="menu" aria-expanded={menu.open} className="bg-surface shadow-float" onClick={(e) => menu.openFrom(e.currentTarget)}>
          <MoreHorizontal size={18} />
        </IconButton>
      </div>
      <MapMenu map={map} anchor={menu.anchor} onClose={menu.close} />
    </div>
  )
})
