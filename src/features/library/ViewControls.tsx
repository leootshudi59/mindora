import { ArrowDownWideNarrow, Check, ChevronDown, LayoutGrid, List } from 'lucide-react'
import { Button } from '@/components/Button'
import { MenuItem, MenuList } from '@/components/Menu'
import { Popover } from '@/components/Popover'
import { SegmentedControl } from '@/components/SegmentedControl'
import { useMenu } from '@/hooks/useMenu'
import { useUiStore, type LibrarySort } from '@/store/uiStore'

const SORTS: Array<{ value: LibrarySort; label: string }> = [
  { value: 'modified', label: 'Last modified' },
  { value: 'name', label: 'Name' },
  { value: 'created', label: 'Date created' },
]

export function ViewControls({ showSort = true }: { showSort?: boolean }) {
  const view = useUiStore((s) => s.libraryView)
  const setView = useUiStore((s) => s.setLibraryView)
  const sort = useUiStore((s) => s.librarySort)
  const setSort = useUiStore((s) => s.setLibrarySort)
  const menu = useMenu()
  return (
    <div className="flex items-center gap-2">
      {showSort && (
        <>
          <Button variant="ghost" size="md" icon={<ArrowDownWideNarrow size={18} />} iconRight={<ChevronDown size={16} />} aria-haspopup="menu" aria-expanded={menu.open} onClick={(e) => menu.openFrom(e.currentTarget)}>
            <span className="hidden sm:inline">{SORTS.find((s) => s.value === sort)?.label}</span>
            <span className="sr-only sm:hidden">Sort</span>
          </Button>
          <Popover open={menu.open} anchor={menu.anchor} onClose={menu.close} placement="bottom-end" role="menu" label="Sort by" sheet>
            <MenuList label="Sort by">
              {SORTS.map((s) => (
                <MenuItem
                  key={s.value}
                  role="menuitemradio"
                  checked={sort === s.value}
                  label={s.label}
                  trailing={sort === s.value ? <Check size={16} /> : undefined}
                  onClick={() => {
                    setSort(s.value)
                    menu.close()
                  }}
                />
              ))}
            </MenuList>
          </Popover>
        </>
      )}
      <SegmentedControl
        label="View"
        value={view}
        onChange={setView}
        options={[
          { value: 'grid', label: 'Grid view', icon: <LayoutGrid size={18} /> },
          { value: 'list', label: 'List view', icon: <List size={18} /> },
        ]}
      />
    </div>
  )
}
