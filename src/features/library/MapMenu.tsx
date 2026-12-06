import { ArrowUpRight, CheckSquare, Copy, FolderInput, FolderOpen, Pencil, RotateCcw, Star, Trash2 } from 'lucide-react'
import type { Folder, MindMap } from '@/types'
import { MenuItem, MenuList, MenuSeparator } from '@/components/Menu'
import { Popover, type Anchor } from '@/components/Popover'
import { useSelectionStore } from '@/store/selectionStore'
import { useLibraryActions } from './LibraryActions'

interface MapMenuProps {
  map: MindMap
  anchor: Anchor
  onClose: () => void
}

/** Context menu of a map card / row (also opened by its "…" button). */
export function MapMenu({ map, anchor, onClose }: MapMenuProps) {
  const a = useLibraryActions()
  const run = (fn: () => void) => () => {
    onClose()
    fn()
  }
  return (
    <Popover open={anchor !== null} anchor={anchor} onClose={onClose} role="menu" label="Mind map actions" sheet placement="bottom-end">
      <MenuList label="Mind map actions">
        {map.trashedAt ? (
          <>
            <MenuItem icon={<RotateCcw size={18} />} label="Restore" onClick={run(() => a.restoreMap(map))} />
            <MenuSeparator />
            <MenuItem icon={<Trash2 size={18} />} label="Delete permanently" danger onClick={run(() => a.deleteMapForever(map))} />
          </>
        ) : (
          <>
            <MenuItem icon={<ArrowUpRight size={18} />} label="Open" onClick={run(() => a.openMap(map.id))} />
            <MenuItem icon={<Pencil size={18} />} label="Rename" onClick={run(() => a.renameMap(map))} />
            <MenuItem icon={<Copy size={18} />} label="Duplicate" onClick={run(() => a.duplicateMap(map))} />
            <MenuItem icon={<FolderInput size={18} />} label="Move to…" onClick={run(() => a.moveMap(map))} />
            <MenuItem icon={<Star size={18} fill={map.favorite ? 'currentColor' : 'none'} />} label={map.favorite ? 'Remove from Favorites' : 'Add to Favorites'} onClick={run(() => a.toggleFavorite(map))} />
            <MenuItem icon={<CheckSquare size={18} />} label="Select" onClick={run(() => useSelectionStore.getState().toggle(map.id))} />
            <MenuSeparator />
            <MenuItem icon={<Trash2 size={18} />} label="Move to Trash" danger onClick={run(() => a.trashMap(map))} />
          </>
        )}
      </MenuList>
    </Popover>
  )
}

interface FolderMenuProps {
  folder: Folder
  anchor: Anchor
  onClose: () => void
  onOpen: () => void
}

export function FolderMenu({ folder, anchor, onClose, onOpen }: FolderMenuProps) {
  const a = useLibraryActions()
  const run = (fn: () => void) => () => {
    onClose()
    fn()
  }
  return (
    <Popover open={anchor !== null} anchor={anchor} onClose={onClose} role="menu" label="Folder actions" sheet placement="bottom-end">
      <MenuList label="Folder actions">
        {folder.trashedAt ? (
          <>
            <MenuItem icon={<RotateCcw size={18} />} label="Restore" onClick={run(() => a.restoreFolder(folder))} />
            <MenuSeparator />
            <MenuItem icon={<Trash2 size={18} />} label="Delete permanently" danger onClick={run(() => a.deleteFolderForever(folder))} />
          </>
        ) : (
          <>
            <MenuItem icon={<FolderOpen size={18} />} label="Open" onClick={run(onOpen)} />
            <MenuItem icon={<Pencil size={18} />} label="Rename" onClick={run(() => a.renameFolder(folder))} />
            <MenuItem icon={<FolderInput size={18} />} label="Move to…" onClick={run(() => a.moveFolder(folder))} />
            <MenuSeparator />
            <MenuItem icon={<Trash2 size={18} />} label="Move to Trash" danger onClick={run(() => a.trashFolder(folder))} />
          </>
        )}
      </MenuList>
    </Popover>
  )
}
