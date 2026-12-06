import { useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { Folder as FolderIcon, MoreHorizontal } from 'lucide-react'
import type { Folder } from '@/types'
import { IconButton } from '@/components/IconButton'
import { useMenu } from '@/hooks/useMenu'
import { cn } from '@/utils/cn'
import { FolderMenu } from './MapMenu'

interface Props {
  folder: Folder
  /** number of maps + subfolders */
  count: number
  /** open the folder (disabled in the trash) */
  to?: string
}

export function FolderCard({ folder, count, to }: Props) {
  const navigate = useNavigate()
  const menu = useMenu()
  const moreRef = useRef<HTMLButtonElement>(null)
  const open = () => to && navigate(to)
  return (
    <div
      className="group relative flex h-14 items-center rounded-md bg-surface shadow-card transition-shadow duration-[180ms] ease-mm hover:shadow-[var(--mm-shadow-card-hover)] focus-within:shadow-[var(--mm-shadow-card-hover)]"
      onContextMenu={(e) => {
        e.preventDefault()
        menu.openAt(e.clientX, e.clientY)
      }}
    >
      <button type="button" className="flex h-full min-w-0 flex-1 items-center gap-3 rounded-md pr-11 pl-3.5 text-left" onClick={() => (to ? open() : menu.openFrom(moreRef.current!))}>
        <FolderIcon size={22} className="shrink-0 text-ink-3" fill="var(--mm-surface-2)" />
        <span className="min-w-0">
          <span className="block truncate text-sm leading-5 font-semibold">{folder.name}</span>
          <span className="block text-xs leading-4 text-ink-3">{count === 1 ? '1 item' : `${count} items`}</span>
        </span>
      </button>
      <div className={cn('absolute top-1/2 right-2 -translate-y-1/2 transition-opacity duration-[120ms]', menu.open ? 'opacity-100' : 'opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100')}>
        <IconButton ref={moreRef} label="Folder actions" size="sm" aria-haspopup="menu" aria-expanded={menu.open} onClick={(e) => menu.openFrom(e.currentTarget)}>
          <MoreHorizontal size={18} />
        </IconButton>
      </div>
      <FolderMenu folder={folder} anchor={menu.anchor} onClose={menu.close} onOpen={open} />
    </div>
  )
}
