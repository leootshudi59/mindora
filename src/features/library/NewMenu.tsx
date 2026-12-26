import { ChevronDown, FileUp, FolderPlus, Network, Plus, Users } from 'lucide-react'
import { Button } from '@/components/Button'
import { MenuItem, MenuList, MenuSeparator } from '@/components/Menu'
import { Popover } from '@/components/Popover'
import { useMenu } from '@/hooks/useMenu'
import { cn } from '@/utils/cn'
import { useLibraryActions } from './LibraryActions'

interface Props {
  /** folder the new item is created in */
  folderId?: string | null
  block?: boolean
  size?: 'md' | 'lg'
  className?: string
}

/** The primary "New" button and its menu. */
export function NewMenu({ folderId = null, block, size = 'lg', className }: Props) {
  const a = useLibraryActions()
  const menu = useMenu()
  return (
    <>
      <Button variant="primary" size={size} block={block} className={cn(className)} icon={<Plus size={20} strokeWidth={2.25} />} iconRight={<ChevronDown size={16} />} aria-haspopup="menu" aria-expanded={menu.open} onClick={(e) => menu.openFrom(e.currentTarget)}>
        New
      </Button>
      <Popover open={menu.open} anchor={menu.anchor} onClose={menu.close} placement="bottom-start" role="menu" label="Create" sheet className="min-w-[240px]">
        <MenuList label="Create">
          <MenuItem
            icon={<Network size={18} />}
            label="Mind map"
            onClick={() => {
              menu.close()
              a.newMap(folderId)
            }}
          />
          <MenuItem
            icon={<Users size={18} />}
            label="Family tree"
            onClick={() => {
              menu.close()
              a.newMap(folderId, 'family')
            }}
          />
          <MenuItem
            icon={<FolderPlus size={18} />}
            label="Folder"
            onClick={() => {
              menu.close()
              a.newFolder(folderId)
            }}
          />
          <MenuSeparator />
          <MenuItem
            icon={<FileUp size={18} />}
            label="Import…"
            onClick={() => {
              menu.close()
              a.openData()
            }}
          />
        </MenuList>
      </Popover>
    </>
  )
}
