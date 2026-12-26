import { ChevronsDownUp, ChevronsUpDown, Clipboard, Crosshair, Focus, Layers, Link2Off, RotateCcw, SquareDashed, StickyNote, X } from 'lucide-react'
import { MenuItem, MenuLabel, MenuList, MenuSeparator } from '@/components/Menu'
import { useEditorStore } from '@/store/editorStore'
import { useUiStore } from '@/store/uiStore'
import { generationStep, hasOffspring, personLabel } from '../model/family'

/** Row of "show N levels" buttons — also used by the map menu. */
export function LevelsRow({ onDone }: { onDone?: () => void }) {
  const showLevels = useEditorStore((s) => s.showLevels)
  const maxDepth = useEditorStore((s) => {
    const m = s.map
    if (!m) return 1
    let d = 0
    const walk = (id: string, depth: number) => {
      d = Math.max(d, depth)
      for (const c of m.nodes[id]?.children ?? []) if (m.nodes[c]) walk(c, depth + generationStep(m.nodes[c]!))
    }
    walk(m.rootId, 0)
    return d
  })
  const levels = Array.from({ length: Math.min(maxDepth, 5) }, (_, i) => i + 1)
  return (
    <div className="px-3 pb-2">
      <div className="flex items-center gap-1" role="group" aria-label="Show levels">
        {levels.map((n) => (
          <button
            key={n}
            type="button"
            className="h-9 flex-1 rounded-sm bg-surface-1 text-sm font-semibold text-ink-2 transition-colors duration-[120ms] hover:bg-surface-2 hover:text-ink"
            aria-label={`Show ${n} level${n === 1 ? '' : 's'}`}
            onClick={() => {
              showLevels(n)
              onDone?.()
            }}
          >
            {n}
          </button>
        ))}
        <button
          type="button"
          className="h-9 flex-[1.6] rounded-sm bg-surface-1 text-sm font-semibold text-ink-2 transition-colors duration-[120ms] hover:bg-surface-2 hover:text-ink"
          aria-label="Show all levels"
          onClick={() => {
            showLevels(Infinity)
            onDone?.()
          }}
        >
          All
        </button>
      </div>
    </div>
  )
}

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
  const hasKids = hasOffspring(nodes, id)
  const boundary = s.map.boundaries.find((b) => b.nodeIds.includes(id))
  const copyText = async () => {
    const lines: string[] = []
    const walk = (nid: string, d: number) => {
      const n = nodes[nid]!
      lines.push(`${'  '.repeat(d)}- ${personLabel(n, nodes)}`)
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
    <MenuList label="More options" className="max-h-[min(70dvh,560px)] overflow-y-auto">
      <MenuItem icon={<Crosshair size={18} />} label="Center on topic" onClick={run(() => s.centerOn(id, true))} />
      <MenuItem icon={<Focus size={18} />} label={s.focusMode ? 'Exit focus mode' : 'Focus on this branch'} onClick={run(() => s.setFocusMode(!s.focusMode))} />
      <MenuSeparator />
      <MenuLabel>
        <span className="inline-flex items-center gap-1.5">
          <Layers size={12} /> Show levels
        </span>
      </MenuLabel>
      <LevelsRow onDone={onDone} />
      <MenuItem icon={<ChevronsDownUp size={18} />} label="Collapse all children" disabled={!hasKids} onClick={run(() => s.collapseBranch(id, true))} />
      <MenuItem icon={<ChevronsUpDown size={18} />} label="Expand all children" disabled={!hasKids} onClick={run(() => s.collapseBranch(id, false))} />
      <MenuSeparator />
      <MenuItem icon={<Clipboard size={18} />} label="Copy branch as text" onClick={run(() => void copyText())} />
      <MenuItem icon={<RotateCcw size={18} />} label="Reset style" onClick={run(() => s.resetStyle(id))} />
      <MenuItem icon={<X size={18} />} label="Remove icon" disabled={!node.icon} onClick={run(() => s.setIcon(null, id))} />
      <MenuItem icon={<StickyNote size={18} />} label="Remove note" disabled={!node.notes} onClick={run(() => s.setNotes(id, ''))} />
      <MenuItem icon={<Link2Off size={18} />} label="Remove link" disabled={!node.link} onClick={run(() => s.setLink(id, ''))} />
      <MenuItem icon={<SquareDashed size={18} />} label="Remove boundary" disabled={!boundary} onClick={run(() => boundary && s.removeBoundary(boundary.id))} />
    </MenuList>
  )
}
