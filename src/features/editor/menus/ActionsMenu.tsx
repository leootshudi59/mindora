import {
  ArrowDownToLine,
  ArrowUpToLine,
  BoxSelect,
  ChevronsDownUp,
  ChevronsUpDown,
  Clipboard,
  Copy,
  CornerDownRight,
  CornerLeftDown,
  CornerLeftUp,
  Cpu,
  Heart,
  ImagePlus,
  IndentDecrease,
  IndentIncrease,
  Link2,
  Merge,
  Pencil,
  Scissors,
  SquareDashed,
  StickyNote,
  Trash2,
  Unlink,
  UserPlus,
  Waypoints,
} from 'lucide-react'
import { MenuItem, MenuList, MenuSeparator } from '@/components/Menu'
import { displayedPeers, useEditorStore } from '@/store/editorStore'
import { useUiStore } from '@/store/uiStore'
import { bloodParentOf, hasOffspring, isFamily } from '../model/family'
import { imageOf } from '../model/media'
import { canAddParent } from '../model/operations'
import { pickImages } from '@/features/media/images'

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)
export const MOD = isMac ? '⌘' : 'Ctrl'
const ALT = isMac ? '⌥' : 'Alt'

/** Everything that can be done to the selected topic(s): create, clipboard, move, select, connect. */
export function ActionsMenu({ onDone }: { onDone: () => void }) {
  const s = useEditorStore()
  const toast = useUiStore((u) => u.toast)
  const id = s.selectedId
  const node = id && s.map ? s.map.nodes[id] : undefined
  if (!id || !node || !s.map) return null
  const isRoot = id === s.map.rootId
  const many = s.selectedIds.length > 1
  const family = isFamily(s.map)
  const attached = !!node.relation // a spouse, or a parent attached above one
  const parent = bloodParentOf(s.map.nodes, id)
  const peers = displayedPeers(s, id)
  const first = peers[0] === id
  const last = peers.at(-1) === id
  const noSiblings = !peers.length // the central topic, floating topics, spouses
  const grand = !!parent && !!bloodParentOf(s.map.nodes, parent)
  const run = (fn: () => void) => () => {
    onDone()
    fn()
  }

  const copy = async (cut: boolean) => {
    const text = cut ? s.cut() : s.copy()
    if (text === null) return
    try {
      await navigator.clipboard.writeText(text)
    } catch {
      /* the in-app clipboard still works */
    }
    toast(cut ? 'Cut' : 'Copied')
  }
  const paste = async () => {
    let text = ''
    try {
      text = await navigator.clipboard.readText()
    } catch {
      /* clipboard read not permitted: fall back to what was copied inside Mindora */
    }
    if (!text) {
      try {
        for (const item of await navigator.clipboard.read()) {
          const type = item.types.find((t) => t.startsWith('image/'))
          if (type) return void (await s.addImages([await item.getType(type)], { nodeId: id }))
        }
      } catch {
        /* pictures can't be read here: Ctrl/⌘ + V still works */
      }
    }
    if (!s.paste(text)) toast('Nothing to paste')
  }

  const chooseImage = async () => {
    const files = await pickImages()
    if (files.length) await s.addImages(files, { nodeId: id, replace: true })
  }

  return (
    <MenuList label="Topic actions" className="max-h-[min(70dvh,560px)] overflow-y-auto">
      <MenuItem icon={<CornerDownRight size={18} />} label="Add child" shortcut="Tab" onClick={run(() => s.addChild(id))} />
      <MenuItem icon={<CornerLeftDown size={18} />} label="Add sibling" shortcut="Enter" disabled={!parent} onClick={run(() => s.addSibling(id))} />
      <MenuItem icon={<CornerLeftUp size={18} />} label="Add sibling above" shortcut="⇧ Enter" disabled={noSiblings} onClick={run(() => s.addSibling(id, 'before'))} />
      {family && <MenuItem icon={<Heart size={18} />} label="Add spouse" onClick={run(() => s.addRelative('spouse', id))} />}
      {family && <MenuItem icon={<UserPlus size={18} />} label="Add parent" disabled={!canAddParent(s.map.nodes, id)} onClick={run(() => s.addRelative('parent', id))} />}
      <MenuItem icon={<Cpu size={18} />} label={family ? 'Add unrelated person' : 'Add floating topic'} onClick={run(() => s.addFloating())} />
      <MenuSeparator />
      <MenuItem icon={<Pencil size={18} />} label="Edit text" shortcut="F2" onClick={run(() => s.startEdit(id))} />
      <MenuItem icon={<StickyNote size={18} />} label={node.notes ? 'Edit note…' : 'Add note…'} shortcut={`${ALT} N`} onClick={run(() => s.setNotesFor(id))} />
      <MenuItem icon={<Link2 size={18} />} label={node.link ? 'Edit link…' : 'Add link…'} shortcut={`${MOD} K`} onClick={run(() => s.setLinkFor(id))} />
      <MenuItem icon={<ImagePlus size={18} />} label={`${imageOf(node) ? 'Replace' : 'Add'} ${family ? 'photo' : 'image'}…`} onClick={run(() => void chooseImage())} />
      <MenuSeparator />
      <MenuItem icon={<Copy size={18} />} label="Copy" shortcut={`${MOD} C`} onClick={run(() => void copy(false))} />
      <MenuItem icon={<Scissors size={18} />} label="Cut" shortcut={`${MOD} X`} disabled={isRoot && !many} onClick={run(() => void copy(true))} />
      <MenuItem icon={<Clipboard size={18} />} label="Paste" shortcut={`${MOD} V`} onClick={run(() => void paste())} />
      <MenuItem icon={<Merge size={18} />} label={many ? 'Duplicate topics' : 'Duplicate'} shortcut={`${MOD} D`} disabled={(isRoot || attached) && !many} onClick={run(() => s.duplicateNode(id))} />
      <MenuSeparator />
      <MenuItem
        icon={node.collapsed ? <ChevronsUpDown size={18} /> : <ChevronsDownUp size={18} />}
        label={node.collapsed ? 'Expand branch' : 'Collapse branch'}
        shortcut="Space"
        disabled={!hasOffspring(s.map.nodes, id)}
        onClick={run(() => s.toggleCollapse(id))}
      />
      <MenuItem icon={<ArrowUpToLine size={18} />} label="Move up" shortcut={`${ALT} ↑`} disabled={noSiblings || first} onClick={run(() => s.reorder(-1, id))} />
      <MenuItem icon={<ArrowDownToLine size={18} />} label="Move down" shortcut={`${ALT} ↓`} disabled={noSiblings || last} onClick={run(() => s.reorder(1, id))} />
      <MenuItem icon={<IndentIncrease size={18} />} label={family ? 'Make child of previous person' : 'Make child of previous topic'} disabled={noSiblings || first} onClick={run(() => s.indent(id))} />
      <MenuItem icon={<IndentDecrease size={18} />} label="Move out one level" shortcut="⇧ Tab" disabled={!grand || attached} onClick={run(() => s.outdent(id))} />
      <MenuItem icon={<Unlink size={18} />} label={family ? 'Detach from the tree' : 'Detach as floating topic'} disabled={!node.parentId} onClick={run(() => s.detachToFloating(id))} />
      <MenuSeparator />
      <MenuItem icon={<BoxSelect size={18} />} label="Select branch" onClick={run(() => s.selectBranch(id))} />
      <MenuItem icon={<BoxSelect size={18} />} label="Select siblings" disabled={!node.parentId} onClick={run(() => s.selectSiblings(id))} />
      <MenuItem icon={<BoxSelect size={18} />} label="Select all" shortcut={`${MOD} A`} onClick={run(() => s.selectAll())} />
      <MenuSeparator />
      <MenuItem icon={<Waypoints size={18} />} label={family ? 'Connect to another person…' : 'Connect to another topic…'} shortcut={`${ALT} C`} onClick={run(() => s.startConnect(many && s.selectedIds.length === 2 ? undefined : id))} />
      <MenuItem icon={<SquareDashed size={18} />} label={many ? 'Add boundary around selection' : 'Add boundary'} onClick={run(() => s.addBoundary())} />
      <MenuSeparator />
      <MenuItem icon={<Trash2 size={18} />} label={many ? 'Delete topics' : 'Delete'} shortcut="Del" danger disabled={isRoot && !many} onClick={run(() => s.deleteNode(id))} />
    </MenuList>
  )
}
