import { ChevronsDownUp, ChevronsUpDown, Crosshair, Focus, RotateCcw, Scissors, Clipboard } from 'lucide-react'
import { MenuItem, MenuList, MenuSeparator } from '@/components/Menu'
import { useEditorStore } from '@/store/editorStore'
import { useUiStore } from '@/store/uiStore'
import { descendantsOf } from '@/utils/tree'

export function MoreMenu({ onDone }: { onDone: () => void }) {
  const s = useEditorStore()
  const toast = useUiStore((u) => u.toast)
  const id = s.selectedId
  const node = id && s.map ? s.map.nodes[id] : undefined
  if (!id || !node || !s.map) return null
  const nodes = s.map.nodes
  const run = (fn: () => void) => () => {
    onDone()
    fn()
  }
  const hasKids = node.children.length > 0
  const copyText = async () => {
    const lines: string[] = []
    const walk = (nid: string, d: number) => {
      const n = nodes[nid]!
      lines.push(`${'  '.repeat(d)}- ${n.text}`)
      n.children.forEach((c) => walk(c, d + 1))
    }
    walk(id, 0)
    try {
      await navigator.clipboard.writeText(lines.join('\n'))
      toast('Branch copied as text')
    } catch {
      toast('Clipboard is not available in this context')
    }
  }
  return (
    <MenuList label="More options">
      <MenuItem icon={<Crosshair size={18} />} label="Center on topic" onClick={run(() => s.centerOn(id, true))} />
      <MenuItem icon={<Focus size={18} />} label={s.focusMode ? 'Exit focus mode' : 'Focus on this branch'} onClick={run(() => s.setFocusMode(!s.focusMode))} />
      <MenuSeparator />
      <MenuItem icon={<ChevronsDownUp size={18} />} label="Collapse all children" disabled={!hasKids} onClick={run(() => s.collapseBranch(id, true))} />
      <MenuItem icon={<ChevronsUpDown size={18} />} label="Expand all children" disabled={!descendantsOf(nodes, id).length} onClick={run(() => s.collapseBranch(id, false))} />
      <MenuSeparator />
      <MenuItem icon={<Clipboard size={18} />} label="Copy branch as text" onClick={run(() => void copyText())} />
      <MenuItem icon={<RotateCcw size={18} />} label="Reset style" onClick={run(() => s.resetStyle(id))} />
      <MenuItem icon={<Scissors size={18} />} label="Remove icon" disabled={!node.icon} onClick={run(() => s.setIcon(null, id))} />
    </MenuList>
  )
}
