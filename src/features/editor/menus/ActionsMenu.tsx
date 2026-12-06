import { ChevronsDownUp, ChevronsUpDown, CornerDownRight, Copy, CornerLeftDown, Pencil, Trash2 } from 'lucide-react'
import { MenuItem, MenuList, MenuSeparator } from '@/components/Menu'
import { useEditorStore } from '@/store/editorStore'

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)
export const MOD = isMac ? '⌘' : 'Ctrl'

export function ActionsMenu({ onDone }: { onDone: () => void }) {
  const s = useEditorStore()
  const id = s.selectedId
  const node = id && s.map ? s.map.nodes[id] : undefined
  if (!id || !node || !s.map) return null
  const isRoot = id === s.map.rootId
  const run = (fn: () => void) => () => {
    onDone()
    fn()
  }
  return (
    <MenuList label="Topic actions">
      <MenuItem icon={<CornerDownRight size={18} />} label="Add child" shortcut="Tab" onClick={run(() => s.addChild(id))} />
      <MenuItem icon={<CornerLeftDown size={18} />} label="Add sibling" shortcut="Enter" disabled={isRoot} onClick={run(() => s.addSibling(id))} />
      <MenuItem icon={<Pencil size={18} />} label="Edit text" shortcut="F2" onClick={run(() => s.startEdit(id))} />
      <MenuItem icon={<Copy size={18} />} label="Duplicate" shortcut={`${MOD} D`} disabled={isRoot} onClick={run(() => s.duplicateNode(id))} />
      <MenuSeparator />
      <MenuItem
        icon={node.collapsed ? <ChevronsUpDown size={18} /> : <ChevronsDownUp size={18} />}
        label={node.collapsed ? 'Expand branch' : 'Collapse branch'}
        shortcut="Space"
        disabled={!node.children.length}
        onClick={run(() => s.toggleCollapse(id))}
      />
      <MenuSeparator />
      <MenuItem icon={<Trash2 size={18} />} label="Delete" shortcut="Del" danger disabled={isRoot} onClick={run(() => s.deleteNode(id))} />
    </MenuList>
  )
}
