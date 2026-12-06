import { useMemo } from 'react'
import { useEditorStore, searchMatches } from '@/store/editorStore'
import { ancestorsOf, descendantsOf } from '@/utils/tree'
import { computeEdges } from './engine/paths'
import { useAnimatedLayout } from './engine/useAnimatedLayout'
import { useLayout } from './engine/useLayout'
import { NodeView } from './NodeView'

/** Renders branches (SVG) and topics (DOM) in world coordinates. */
export function MapView() {
  const map = useEditorStore((s) => s.map)
  const selectedId = useEditorStore((s) => s.selectedId)
  const editing = useEditorStore((s) => s.editing)
  const focusMode = useEditorStore((s) => s.focusMode)
  const presenting = useEditorStore((s) => s.presenting)
  const presentIndex = useEditorStore((s) => s.presentIndex)
  const searchQuery = useEditorStore((s) => s.searchQuery)
  const searchIndex = useEditorStore((s) => s.searchIndex)

  const target = useLayout()
  const layout = useAnimatedLayout(target)
  const edges = useMemo(() => (layout ? computeEdges(layout) : []), [layout])

  const focusSet = useMemo(() => {
    if (!map || !focusMode || !selectedId || !map.nodes[selectedId]) return null
    return new Set([selectedId, ...ancestorsOf(map.nodes, selectedId), ...descendantsOf(map.nodes, selectedId)])
  }, [map, focusMode, selectedId])

  const revealed = useMemo(() => (presenting && target ? new Set(target.order.slice(0, presentIndex + 1)) : null), [presenting, target, presentIndex])
  const matches = useMemo(() => (searchQuery ? searchMatches(map, searchQuery) : []), [map, searchQuery])
  const matchSet = useMemo(() => new Set(matches), [matches])
  const activeMatch = matches[searchIndex]

  if (!map || !layout) return null
  const { items, order } = layout

  const isHidden = (id: string) => (revealed ? !revealed.has(id) : false)
  const isDim = (id: string) => (focusSet ? !focusSet.has(id) : false)

  return (
    <>
      <svg className="mm-edges" aria-hidden="true">
        {edges.map((e) => {
          const hidden = isHidden(e.id)
          const dim = isDim(e.id)
          const opacity = hidden ? 0 : dim ? 0.2 : 1
          return e.filled ? (
            <path key={e.id} className="mm-edge" d={e.d} fill={e.color} style={{ opacity }} />
          ) : (
            <path key={e.id} className="mm-edge" d={e.d} fill="none" stroke={e.color} strokeWidth={e.strokeWidth} strokeLinecap="round" style={{ opacity }} />
          )
        })}
      </svg>
      {order.map((id) => {
        const item = items[id]!
        const node = map.nodes[id]
        if (!node) return null
        return (
          <NodeView
            key={id}
            item={item}
            node={node}
            selected={selectedId === id && !presenting}
            editing={editing?.id === id}
            hidden={isHidden(id)}
            dim={isDim(id)}
            match={activeMatch === id ? 2 : matchSet.has(id) ? 1 : 0}
            readOnly={presenting}
          />
        )
      })}
    </>
  )
}
