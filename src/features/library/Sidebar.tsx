import { useState } from 'react'
import { NavLink, useMatch } from 'react-router-dom'
import { ChevronRight, Clock, Folder as FolderIcon, FolderOpen, HardDrive, House, Library, Star, Trash2, X } from 'lucide-react'
import type { Folder } from '@/types'
import { IconButton } from '@/components/IconButton'
import { Logo } from '@/components/Logo'
import { useLibraryStore } from '@/store/libraryStore'
import { cn } from '@/utils/cn'
import { useLibraryActions } from './LibraryActions'
import { NewMenu } from './NewMenu'
import { folderChain, sortFolders } from './utils'

const itemBase = 'flex h-9 w-full items-center gap-3 rounded-md px-3 text-sm font-medium transition-colors duration-[120ms] ease-mm'
const itemState = (active: boolean) => (active ? 'bg-brand-100 font-semibold text-brand' : 'text-ink hover:bg-surface-1 active:bg-surface-2')

function NavItem({ to, icon, label, end }: { to: string; icon: React.ReactNode; label: string; end?: boolean }) {
  return (
    <NavLink to={to} end={end} className={({ isActive }) => cn(itemBase, itemState(isActive))}>
      {icon}
      <span className="truncate">{label}</span>
    </NavLink>
  )
}

function FolderBranch({ folders, parentId, depth, activeChain, activeId }: { folders: Folder[]; parentId: string; depth: number; activeChain: Set<string>; activeId: string | null }) {
  const kids = sortFolders(folders.filter((f) => f.parentId === parentId && !f.trashedAt))
  return (
    <>
      {kids.map((f) => (
        <FolderRow key={f.id} folder={f} folders={folders} depth={depth} activeChain={activeChain} activeId={activeId} />
      ))}
    </>
  )
}

function FolderRow({ folder, folders, depth, activeChain, activeId }: { folder: Folder; folders: Folder[]; depth: number; activeChain: Set<string>; activeId: string | null }) {
  const hasKids = folders.some((f) => f.parentId === folder.id && !f.trashedAt)
  const [open, setOpen] = useState(activeChain.has(folder.id))
  const active = activeId === folder.id
  return (
    <>
      <div className="relative">
        <NavLink to={`/maps/folder/${folder.id}`} className={cn(itemBase, itemState(active))} style={{ paddingLeft: 12 + 12 * depth + 20 }}>
          {active ? <FolderOpen size={18} className="shrink-0" /> : <FolderIcon size={18} className="shrink-0" />}
          <span className="truncate">{folder.name}</span>
        </NavLink>
        {hasKids && (
          <button
            type="button"
            aria-label={open ? `Collapse ${folder.name}` : `Expand ${folder.name}`}
            aria-expanded={open}
            onClick={() => setOpen((o) => !o)}
            className="absolute top-1.5 flex size-6 items-center justify-center rounded-xs text-ink-3 hover:bg-surface-2"
            style={{ left: 8 + 12 * depth }}
          >
            <ChevronRight size={14} className={cn('transition-transform duration-[120ms]', open && 'rotate-90')} />
          </button>
        )}
      </div>
      {open && hasKids && <FolderBranch folders={folders} parentId={folder.id} depth={depth + 1} activeChain={activeChain} activeId={activeId} />}
    </>
  )
}

interface Props {
  /** drawer mode (tablet / phone) */
  drawer?: boolean
  open?: boolean
  onClose?: () => void
}

export function Sidebar({ drawer, open, onClose }: Props) {
  const actions = useLibraryActions()
  const folders = useLibraryStore((s) => s.folders)
  const folderMatch = useMatch('/maps/folder/:folderId')
  const activeId = folderMatch?.params.folderId ?? null
  const chain = new Set(folderChain(folders, activeId).map((f) => f.id))
  const topLevel = sortFolders(folders.filter((f) => !f.parentId && !f.trashedAt))

  const content = (
    <div className="flex h-full w-full flex-col bg-surface">
      <div className="flex h-16 shrink-0 items-center justify-between pr-3 pl-5">
        <Logo />
        {drawer && (
          <IconButton label="Close menu" noTooltip onClick={onClose}>
            <X size={20} />
          </IconButton>
        )}
      </div>
      <div className="px-4 pt-1 pb-4">
        <NewMenu block />
      </div>
      <nav aria-label="Library" className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto px-3 pb-3" onClick={(e) => drawer && (e.target as HTMLElement).closest('a') && onClose?.()}>
        <NavItem to="/" end icon={<House size={20} />} label="Home" />
        <NavItem to="/recents" icon={<Clock size={20} />} label="Recents" />
        <NavItem to="/favorites" icon={<Star size={20} />} label="Favorites" />
        <div className="mt-3 mb-1 px-3 text-2xs font-semibold tracking-wide text-ink-3 uppercase">Library</div>
        <NavLink to="/maps" end className={({ isActive }) => cn(itemBase, itemState(isActive && !activeId))}>
          <Library size={20} />
          <span className="truncate">Mind maps</span>
        </NavLink>
        {topLevel.map((f) => (
          <FolderRow key={f.id} folder={f} folders={folders} depth={0} activeChain={chain} activeId={activeId} />
        ))}
      </nav>
      <div className="shrink-0 border-t border-line px-3 py-2">
        <NavItem to="/trash" icon={<Trash2 size={20} />} label="Trash" />
        <button type="button" onClick={() => actions.openData()} className="m-0 mt-1 flex w-full items-center gap-2 rounded-sm px-3 pb-1 text-left text-xs leading-4 text-ink-3 hover:text-ink hover:underline" aria-label="Saved on this device — backup, restore and import">
          <HardDrive size={14} className="shrink-0" />
          Saved on this device
        </button>
      </div>
    </div>
  )

  if (!drawer) {
    return (
      <aside className="hidden h-full w-[var(--mm-sidebar-w)] shrink-0 border-r border-line lg:block" aria-label="Sidebar">
        {content}
      </aside>
    )
  }
  return (
    <div className={cn('fixed inset-0 lg:hidden', open ? '' : 'pointer-events-none')} style={{ zIndex: 'var(--mm-z-modal)' as unknown as number }} aria-hidden={!open}>
      <div className={cn('absolute inset-0 transition-opacity duration-[180ms]', open ? 'opacity-100' : 'opacity-0')} style={{ background: 'var(--mm-scrim)' }} onPointerDown={onClose} />
      <aside className={cn('absolute inset-y-0 left-0 w-[min(288px,86vw)] transition-transform duration-[260ms] ease-mm', open ? 'translate-x-0' : '-translate-x-full')} style={{ boxShadow: 'var(--mm-shadow-dialog)' }} aria-label="Sidebar">
        {content}
      </aside>
    </div>
  )
}
