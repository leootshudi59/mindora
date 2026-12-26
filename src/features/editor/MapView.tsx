import { memo, useMemo } from 'react'
import { useEditorStore, searchMatches } from '@/store/editorStore'
import { ancestorsOf, descendantsOf } from '@/utils/tree'
import { lineageOf, spousesOf } from './model/family'
import { applyDrag } from './engine/applyDrag'
import { draggedItemIds } from './engine/dnd'
import { edgesFor } from './engine/edgeCache'
import { bendFromHandle, computeBoundaries, computeConnections, type BoundaryGeom, type ConnectionGeom, type EdgeGeom } from './engine/paths'
import { useAnimatedLayout } from './engine/useAnimatedLayout'
import { useLayout } from './engine/useLayout'
import { textWidth } from './engine/measure'
import { NodeView } from './NodeView'

const EdgePath = memo(function EdgePath({ e, opacity }: { e: EdgeGeom; opacity: number }) {
  return e.filled ? (
    <path className="mm-edge" d={e.d} fill={e.color} style={{ opacity }} />
  ) : (
    <path className="mm-edge" d={e.d} fill="none" stroke={e.color} strokeWidth={e.strokeWidth} strokeDasharray={e.dasharray} strokeLinecap="round" style={{ opacity }} />
  )
})

const BoundaryShape = memo(function BoundaryShape({ b, selected, opacity }: { b: BoundaryGeom; selected: boolean; opacity: number }) {
  const store = useEditorStore.getState
  const { x, y, w, h } = b.rect
  return (
    <g style={{ opacity }} data-boundary-id={b.id}>
      <rect x={x} y={y} width={w} height={h} rx={18} fill={b.color} fillOpacity={0.07} stroke={b.color} strokeWidth={selected ? 3 : 2} strokeDasharray={selected ? undefined : '7 6'} strokeOpacity={selected ? 0.95 : 0.7} pointerEvents="none" />
      <rect
        className="mm-hit"
        data-canvas-hit
        x={x}
        y={y}
        width={w}
        height={h}
        rx={18}
        fill="none"
        stroke="transparent"
        strokeWidth={14}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation()
          store().selectBoundary(b.id)
        }}
      />
      {b.label && (
        <text x={x + 14} y={y - 7} fontSize={12} fontWeight={600} fill={b.color} pointerEvents="none">
          {b.label}
        </text>
      )}
    </g>
  )
})

const ConnectionShape = memo(function ConnectionShape({ c, selected, opacity }: { c: ConnectionGeom; selected: boolean; opacity: number }) {
  const store = useEditorStore.getState
  const labelW = c.label ? textWidth(c.label, 12, 600, false) + 16 : 0
  return (
    <g style={{ opacity }} data-connection-id={c.id}>
      {selected && <path d={c.d} fill="none" stroke="var(--mm-brand)" strokeOpacity={0.22} strokeWidth={c.width + 9} strokeLinecap="round" pointerEvents="none" />}
      <path d={c.d} fill="none" stroke={c.color} strokeWidth={c.width} strokeDasharray={c.dasharray} strokeLinecap="round" pointerEvents="none" />
      {c.arrows.map((a, i) => (
        <path key={i} d={a} fill={c.color} pointerEvents="none" />
      ))}
      <path
        className="mm-hit"
        data-canvas-hit
        d={c.d}
        fill="none"
        stroke="transparent"
        strokeWidth={Math.max(16, c.width + 12)}
        strokeLinecap="round"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation()
          store().selectConnection(c.id)
        }}
        onDoubleClick={(e) => {
          e.stopPropagation()
          store().selectConnection(c.id)
        }}
      />
      {selected && (
        <circle
          className="mm-handle"
          data-canvas-hit
          cx={c.mid.x}
          cy={c.mid.y}
          r={7}
          onPointerDown={(e) => {
            e.stopPropagation()
            e.preventDefault()
            const el = e.currentTarget
            el.setPointerCapture(e.pointerId)
            const canvas = el.closest('.mm-canvas')!
            const move = (ev: PointerEvent) => {
              const rect = canvas.getBoundingClientRect()
              const w = store().screenToWorld(ev.clientX - rect.left, ev.clientY - rect.top)
              store().updateConnection(c.id, { bend: bendFromHandle(c.a, c.b, c.start, c.end, w) }, `bend:${c.id}`)
            }
            const up = () => {
              el.removeEventListener('pointermove', move)
              el.removeEventListener('pointerup', up)
              el.removeEventListener('pointercancel', up)
            }
            el.addEventListener('pointermove', move)
            el.addEventListener('pointerup', up)
            el.addEventListener('pointercancel', up)
          }}
        />
      )}
      {c.label && (
        <g pointerEvents="none">
          <rect x={c.mid.x - labelW / 2} y={c.mid.y - 11} width={labelW} height={22} rx={11} fill="var(--mm-canvas)" stroke={c.color} strokeWidth={1.5} />
          <text x={c.mid.x} y={c.mid.y + 4.2} textAnchor="middle" fontSize={12} fontWeight={600} fill="var(--mm-ink)">
            {c.label}
          </text>
        </g>
      )}
    </g>
  )
})

/** Renders branches (SVG) and topics (DOM) in world coordinates. */
export function MapView() {
  const map = useEditorStore((s) => s.map)
  const selectedIds = useEditorStore((s) => s.selectedIds)
  const selectedId = useEditorStore((s) => s.selectedId)
  const selectedConnectionId = useEditorStore((s) => s.selectedConnectionId)
  const selectedBoundaryId = useEditorStore((s) => s.selectedBoundaryId)
  const connectFrom = useEditorStore((s) => s.connectMode?.fromId ?? null)
  const editing = useEditorStore((s) => s.editing)
  const focusMode = useEditorStore((s) => s.focusMode)
  const presenting = useEditorStore((s) => s.presenting)
  const presentIndex = useEditorStore((s) => s.presentIndex)
  const searchQuery = useEditorStore((s) => s.searchQuery)
  const searchIndex = useEditorStore((s) => s.searchIndex)
  const drag = useEditorStore((s) => s.drag)

  const target = useLayout()
  const animated = useAnimatedLayout(target)
  const layout = useMemo(() => (animated && map && drag ? applyDrag(animated, map.nodes, drag.ids, drag.dx, drag.dy) : animated), [animated, map, drag])

  const edges = useMemo(() => (layout ? edgesFor(layout) : []), [layout])
  const boundaries = useMemo(() => (layout && map ? computeBoundaries(map.boundaries, layout, (id) => map.nodes[id]?.children ?? []) : []), [layout, map])
  const connections = useMemo(() => (layout && map ? computeConnections(map.connections, layout) : []), [layout, map])

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds])
  const lifted = useMemo(() => (drag && target && map ? draggedItemIds(target, map.nodes, drag.ids) : null), [drag, target, map])

  const focusSet = useMemo(() => {
    if (!map || !focusMode || !selectedId || !map.nodes[selectedId]) return null
    // in a family tree: the whole couple, its descendants, and both parents at every generation above
    const base = lineageOf(map.nodes, selectedId)
    const up = ancestorsOf(map.nodes, base)
    return new Set([base, ...up, ...up.flatMap((a) => spousesOf(map.nodes, a)), ...descendantsOf(map.nodes, base)])
  }, [map, focusMode, selectedId])

  const revealed = useMemo(() => (presenting && target ? new Set(target.order.slice(0, presentIndex + 1)) : null), [presenting, target, presentIndex])
  const matches = useMemo(() => (searchQuery ? searchMatches(map, searchQuery) : []), [map, searchQuery])
  const matchSet = useMemo(() => new Set(matches), [matches])
  const activeMatch = matches[searchIndex]

  if (!map || !layout) return null
  const { items, order } = layout

  const isHidden = (id: string) => (revealed ? !revealed.has(id) : false)
  const isDim = (id: string) => (focusSet ? !focusSet.has(id) : false)
  const dropParent = drag?.drop?.kind === 'child' && drag.drop.indicator.type === 'node' ? drag.drop.indicator.id : null
  const dropLine = drag?.drop?.kind === 'child' && drag.drop.indicator.type === 'line' ? drag.drop.indicator : null

  return (
    <>
      <svg className="mm-edges" aria-hidden="true">
        {boundaries.map((b) => (
          <BoundaryShape key={b.id} b={b} selected={selectedBoundaryId === b.id} opacity={presenting ? 0.6 : 1} />
        ))}
        {edges.map((e) => (
          <EdgePath key={e.id} e={e} opacity={isHidden(e.id) ? 0 : isDim(e.id) ? 0.2 : 1} />
        ))}
        {edges.map((e) => e.rings && <path key={e.id} className="mm-edge" data-rings={e.id} d={e.rings.d} fill={e.rings.fill} stroke={e.rings.color} strokeWidth={2} style={{ opacity: isHidden(e.id) ? 0 : isDim(e.id) ? 0.2 : 1 }} />)}
        {connections.map((c) => {
          const conn = map.connections.find((x) => x.id === c.id)
          const hidden = conn ? isHidden(conn.fromId) || isHidden(conn.toId) : false
          const dim = conn ? isDim(conn.fromId) && isDim(conn.toId) : false
          return <ConnectionShape key={c.id} c={c} selected={selectedConnectionId === c.id} opacity={hidden ? 0 : dim ? 0.2 : 1} />
        })}
        {dropLine && <line className="mm-drop-line" x1={dropLine.x1} y1={dropLine.y1} x2={dropLine.x2} y2={dropLine.y2} />}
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
            selected={selectedSet.has(id) && !presenting}
            primary={selectedId === id}
            editing={editing?.id === id}
            hidden={isHidden(id)}
            dim={isDim(id)}
            match={activeMatch === id ? 2 : matchSet.has(id) ? 1 : 0}
            readOnly={presenting}
            lifted={!!lifted?.has(id)}
            dropTarget={dropParent === id}
            connectSource={connectFrom === id}
            connecting={!!connectFrom}
          />
        )
      })}
    </>
  )
}
