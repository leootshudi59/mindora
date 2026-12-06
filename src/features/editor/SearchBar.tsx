import { useEffect, useRef } from 'react'
import { ChevronDown, ChevronUp, Search, X } from 'lucide-react'
import { IconButton } from '@/components/IconButton'
import { useBreakpoint } from '@/hooks/useMediaQuery'
import { searchMatches, useEditorStore } from '@/store/editorStore'

export function SearchBar() {
  const open = useEditorStore((s) => s.searchOpen)
  const query = useEditorStore((s) => s.searchQuery)
  const index = useEditorStore((s) => s.searchIndex)
  const map = useEditorStore((s) => s.map)
  const setQuery = useEditorStore((s) => s.setSearchQuery)
  const step = useEditorStore((s) => s.stepSearch)
  const close = useEditorStore((s) => s.closeSearch)
  const ref = useRef<HTMLInputElement>(null)
  const bp = useBreakpoint()

  useEffect(() => {
    if (open) ref.current?.focus()
  }, [open])

  if (!open) return null
  const count = searchMatches(map, query).length
  return (
    <div
      className="mm-float mm-pop absolute right-[var(--mm-float-gap)] left-[var(--mm-float-gap)] flex items-center gap-1 p-1 sm:right-auto sm:w-[360px]"
      style={{ top: bp === 'phone' ? 112 : 68, zIndex: 'var(--mm-z-controls)' as unknown as number, ['--mm-origin' as string]: 'top left' }}
      role="search"
    >
      <Search size={18} className="mx-2 shrink-0 text-ink-3" />
      <input
        ref={ref}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Search topics"
        aria-label="Search topics"
        className="h-9 min-w-0 flex-1 bg-transparent text-sm font-medium outline-none placeholder:text-ink-3"
        onKeyDown={(e) => {
          e.stopPropagation()
          if (e.key === 'Enter') step(e.shiftKey ? -1 : 1)
          if (e.key === 'Escape') close()
        }}
      />
      <span className="shrink-0 px-1 text-xs font-semibold text-ink-3 tabular-nums" aria-live="polite">
        {query ? (count ? `${index + 1} / ${count}` : 'No results') : ''}
      </span>
      <IconButton label="Previous result" size="sm" disabled={!count} onClick={() => step(-1)}>
        <ChevronUp size={18} />
      </IconButton>
      <IconButton label="Next result" size="sm" disabled={!count} onClick={() => step(1)}>
        <ChevronDown size={18} />
      </IconButton>
      <IconButton label="Close search" size="sm" onClick={close}>
        <X size={18} />
      </IconButton>
    </div>
  )
}
