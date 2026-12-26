import { Copy, FolderInput, RotateCcw, Star, Trash2, X, Download } from 'lucide-react'
import { useLocation } from 'react-router-dom'
import { IconButton } from '@/components/IconButton'
import { useBreakpoint } from '@/hooks/useMediaQuery'
import { useLibraryStore } from '@/store/libraryStore'
import { useSelectionStore } from '@/store/selectionStore'
import { cn } from '@/utils/cn'
import { useLibraryActions } from './LibraryActions'

function BarButton({ label, icon, onClick, danger, showLabel }: { label: string; icon: React.ReactNode; onClick: () => void; danger?: boolean; showLabel: boolean }) {
  return showLabel ? (
    <button type="button" onClick={onClick} className={cn('flex h-9 items-center gap-2 rounded-md px-3 text-sm font-semibold transition-colors duration-[120ms] hover:bg-surface-1', danger ? 'text-danger hover:bg-danger-50' : 'text-ink')}>
      {icon}
      {label}
    </button>
  ) : (
    <IconButton label={label} onClick={onClick} className={danger ? 'text-danger' : undefined}>
      {icon}
    </IconButton>
  )
}

/** Actions on the selected maps — appears as soon as something is selected. */
export function BulkBar() {
  const ids = useSelectionStore((s) => s.ids)
  const clear = useSelectionStore((s) => s.clear)
  const maps = useLibraryStore((s) => s.maps)
  const a = useLibraryActions()
  const { pathname } = useLocation()
  const bp = useBreakpoint()
  if (!ids.length) return null
  const inTrash = pathname === '/trash'
  const selected = maps.filter((m) => ids.includes(m.id))
  const allFav = selected.length > 0 && selected.every((m) => m.favorite)
  const wide = bp !== 'phone'

  return (
    <div className="mm-float mm-pop fixed bottom-5 left-1/2 flex max-w-[calc(100vw-16px)] -translate-x-1/2 items-center gap-0.5 p-1" style={{ zIndex: 'var(--mm-z-panel)' as unknown as number }} role="toolbar" aria-label="Selected mind maps" data-testid="bulk-bar">
      <span className="px-3 text-sm font-semibold whitespace-nowrap" aria-live="polite">
        {ids.length} selected
      </span>
      <span className="mx-0.5 h-5 w-px bg-line" aria-hidden="true" />
      {inTrash ? (
        <>
          <BarButton label="Restore" icon={<RotateCcw size={18} />} showLabel={wide} onClick={() => a.bulkRestore(ids)} />
          <BarButton label="Delete permanently" icon={<Trash2 size={18} />} danger showLabel={wide} onClick={() => a.bulkDelete(ids)} />
        </>
      ) : (
        <>
          <BarButton label="Move to…" icon={<FolderInput size={18} />} showLabel={wide} onClick={() => a.bulkMove(ids)} />
          <BarButton label={allFav ? 'Unfavorite' : 'Favorite'} icon={<Star size={18} fill={allFav ? 'currentColor' : 'none'} />} showLabel={wide} onClick={() => a.bulkFavorite(ids, !allFav)} />
          <BarButton label="Duplicate" icon={<Copy size={18} />} showLabel={wide} onClick={() => a.bulkDuplicate(ids)} />
          <BarButton label="Export" icon={<Download size={18} />} showLabel={wide} onClick={() => void a.bulkExport(ids)} />
          <BarButton label="Move to Trash" icon={<Trash2 size={18} />} danger showLabel={wide} onClick={() => a.bulkTrash(ids)} />
        </>
      )}
      <span className="mx-0.5 h-5 w-px bg-line" aria-hidden="true" />
      <IconButton label="Clear selection" onClick={clear}>
        <X size={18} />
      </IconButton>
    </div>
  )
}
