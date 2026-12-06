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

export const LIST_COLUMNS = 'grid-cols-[64px_minmax(0,1fr)_72px] sm:grid-cols-[64px_minmax(0,1fr)_160px_72px] lg:grid-cols-[64px_minmax(0,1fr)_220px_170px_72px]'

interface Props {
  map: MindMap
  location: string
}

export const MapRow = memo(function MapRow({ map, location }: Props) {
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
  const when = trashed ? relativeTime(map.trashedAt!) : relativeTime(map.updatedAt)

  const main = (
    <>
      <div className="h-10 w-14 overflow-hidden rounded-sm border border-line">
        <MapPreview map={map} className={cn('size-full', trashed && 'opacity-60')} />
      </div>
      <div className="min-w-0">
        <div className="truncate text-sm font-semibold">{map.title}</div>
        <div className="truncate text-xs text-ink-3 sm:hidden">{when}</div>
      </div>
      <div className="hidden truncate text-sm text-ink-2 sm:block">{location}</div>
      <div className="hidden truncate text-sm text-ink-2 lg:block">{when}</div>
    </>
  )

  const rowClass = cn('grid min-h-[60px] items-center gap-x-4 px-3 py-2', LIST_COLUMNS)

  return (
    <div
      data-selected={selected ? 'true' : undefined}
      className={cn('group relative border-b border-line last:border-b-0 hover:bg-surface-1 focus-within:bg-surface-1', selected && 'bg-brand-50 hover:bg-brand-50')}
      onContextMenu={(e) => {
        e.preventDefault()
        menu.openAt(e.clientX, e.clientY)
      }}
    >
      {trashed ? (
        <button type="button" className={cn(rowClass, 'w-full text-left')} onClick={(e) => (selecting || e.shiftKey || e.metaKey || e.ctrlKey ? select(e) : menu.openFrom(moreRef.current!))}>
          {main}
          <span />
        </button>
      ) : (
        <Link
          to={`/map/${map.id}`}
          className={rowClass}
          aria-label={`Open ${map.title}`}
          onClick={(e) => {
            if (selecting || e.shiftKey || e.metaKey || e.ctrlKey) {
              e.preventDefault()
              select(e)
            }
          }}
        >
          {main}
          <span />
        </Link>
      )}
      <button
        type="button"
        role="checkbox"
        aria-checked={selected}
        aria-label={`Select ${map.title}`}
        onClick={(e) => select(e)}
        className={cn(
          'absolute bottom-3 left-[18px] flex size-[20px] items-center justify-center rounded-sm border-2 transition-opacity duration-[120ms]',
          selected ? 'border-brand bg-brand text-white opacity-100' : 'border-ink-3 bg-surface text-transparent hover:border-brand',
          !selected && !selecting && 'opacity-0 group-focus-within:opacity-100 group-hover:opacity-100',
        )}
      >
        <Check size={13} strokeWidth={3.25} />
      </button>
      <div className="absolute top-1/2 right-3 flex -translate-y-1/2 items-center gap-0.5">
        {!trashed && (
          <IconButton
            label={map.favorite ? 'Remove from Favorites' : 'Add to Favorites'}
            size="sm"
            aria-pressed={map.favorite}
            onClick={() => actions.toggleFavorite(map)}
            className={cn(!map.favorite && 'opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100')}
            style={{ color: map.favorite ? '#f19d00' : undefined }}
          >
            <Star size={16} fill={map.favorite ? 'currentColor' : 'none'} />
          </IconButton>
        )}
        <IconButton ref={moreRef} label="More actions" size="sm" aria-haspopup="menu" aria-expanded={menu.open} onClick={(e) => menu.openFrom(e.currentTarget)}>
          <MoreHorizontal size={18} />
        </IconButton>
      </div>
      <MapMenu map={map} anchor={menu.anchor} onClose={menu.close} />
    </div>
  )
})

export function MapListHeader() {
  return (
    <div className={cn('grid items-center gap-x-4 border-b border-line px-3 py-2 text-xs font-semibold text-ink-3', LIST_COLUMNS)} role="row">
      <span />
      <span>Name</span>
      <span className="hidden sm:block">Location</span>
      <span className="hidden lg:block">Last modified</span>
      <span />
    </div>
  )
}
