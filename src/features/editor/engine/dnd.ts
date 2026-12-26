import type { MindMapLayout, MindMapNode, NodeSide, Point } from '@/types'
import { descendantsOf } from '@/utils/tree'
import type { LayoutItem, LayoutResult } from './layout'

/**
 * Where a dragged branch lands. Pure geometry on top of the layout result — no DOM, no store.
 *
 *  - dropping **on** a topic (its middle part) makes the dragged branch a child of it;
 *  - dropping near the **edge** of a topic, or between two siblings, inserts it among its siblings;
 *  - dropping close to a topic but outside it goes by direction: beyond the end of a topic = child,
 *    above / below = sibling;
 *  - dropping in empty space is a free placement when allowed (Manual layout, floating topics).
 */
export type DropIndicator =
  | { type: 'node'; id: string }
  | { type: 'line'; x1: number; y1: number; x2: number; y2: number }

export type DropTarget =
  | { kind: 'child'; parentId: string; index?: number; side?: NodeSide; coParentId?: string | null; indicator: DropIndicator }
  | { kind: 'free' }

export interface DropQuery {
  layout: Pick<LayoutResult, 'items' | 'order'>
  nodes: Record<string, MindMapNode>
  rootId: string
  /** top-most dragged topics (the central topic is never dragged) */
  dragged: readonly string[]
  /** pointer position in world coordinates */
  point: Point
  mapLayout: MindMapLayout
  /** may the branch be dropped in empty space? */
  allowFree: boolean
  /** world distance within which an empty-space drop still snaps to the nearest topic */
  reach?: number
}

const EDGE = 0.28
const GRAB = 6

const inRect = (p: Point, it: LayoutItem, pad: number) => p.x >= it.x - pad && p.x <= it.x + it.w + pad && p.y >= it.y - pad && p.y <= it.y + it.h + pad

function distToRect(p: Point, it: LayoutItem): number {
  const dx = Math.max(it.x - p.x, 0, p.x - (it.x + it.w))
  const dy = Math.max(it.y - p.y, 0, p.y - (it.y + it.h))
  return Math.hypot(dx, dy)
}

export function computeDrop(q: DropQuery): DropTarget | null {
  const { layout, nodes, rootId, dragged, point, mapLayout } = q
  const blocked = new Set<string>()
  for (const d of dragged) {
    blocked.add(d)
    for (const x of descendantsOf(nodes, d)) blocked.add(x)
  }

  // 1. topic under the pointer (the deepest / last drawn one wins)
  let hit: LayoutItem | null = null
  for (const id of layout.order) {
    if (blocked.has(id)) continue
    const it = layout.items[id]!
    if (inRect(point, it, GRAB)) hit = it
  }

  // 2. otherwise the nearest topic within reach
  let near: LayoutItem | null = null
  if (!hit) {
    const reach = q.reach ?? 90
    let best = reach
    for (const id of layout.order) {
      if (blocked.has(id)) continue
      const it = layout.items[id]!
      const d = distToRect(point, it)
      if (d < best) {
        best = d
        near = it
      }
    }
    if (!near) return q.allowFree ? { kind: 'free' } : null
  }
  const target = (hit ?? near)!
  const sideByPointer = (it: LayoutItem): NodeSide => (point.x < it.x + it.w / 2 ? 'left' : 'right')

  const asChild = (it: LayoutItem): DropTarget => {
    const isCentral = it.id === rootId && it.dir === 'both'
    return { kind: 'child', parentId: it.id, side: isCentral ? sideByPointer(it) : undefined, indicator: { type: 'node', id: it.id } }
  }

  // top-level topics (central + floating) cannot have siblings: always a child drop
  if (!target.parentId || target.side === 'up') return asChild(target)
  // on a spouse: a child of the couple
  if (target.side === 'spouse') return { kind: 'child', parentId: target.parentId, coParentId: target.id, indicator: { type: 'node', id: target.id } }

  const parent = nodes[target.parentId]!
  const remaining = parent.children.filter((c) => !blocked.has(c))
  const at = remaining.indexOf(target.id)
  // siblings are stacked along y, except in an org chart where they sit side by side
  const horizontalSiblings = target.side === 'down'
  // on the left of the central topic the visual order is the reverse of the logical one
  const mirrored = target.parentId === rootId && target.side === 'left' && (mapLayout === 'map' || mapLayout === 'manual')
  // a family tree may draw brothers and sisters in another order: look at the neighbour on screen
  const xOf = (i: number) => (nodes[remaining[i] ?? '']?.relation ? undefined : layout.items[remaining[i] ?? '']?.x)
  const [prev, next] = [xOf(at - 1), xOf(at + 1)]
  const reversed = target.details ? (next !== undefined ? next < target.x : prev !== undefined && prev > target.x) : mirrored
  const sideForSibling: NodeSide | undefined = target.parentId === rootId && (mapLayout === 'map' || mapLayout === 'manual') ? (target.side === 'left' ? 'left' : 'right') : undefined

  const siblingDrop = (before: boolean): DropTarget => {
    const visualBefore = reversed ? !before : before
    const index = visualBefore ? at : at + 1
    const indicator: DropIndicator = horizontalSiblings
      ? { type: 'line', x1: before ? target.x - 8 : target.x + target.w + 8, y1: target.y, x2: before ? target.x - 8 : target.x + target.w + 8, y2: target.y + target.h }
      : { type: 'line', x1: target.x, y1: before ? target.y - 7 : target.y + target.h + 7, x2: target.x + target.w, y2: before ? target.y - 7 : target.y + target.h + 7 }
    // family tree: a sibling has the same two parents
    const co = nodes[target.id]!.coParentId
    return { kind: 'child', parentId: target.parentId!, index, side: sideForSibling, ...(target.details ? { coParentId: co } : {}), indicator }
  }

  if (hit) {
    const rel = horizontalSiblings ? (point.x - target.x) / target.w : (point.y - target.y) / target.h
    if (rel < EDGE) return siblingDrop(true)
    if (rel > 1 - EDGE) return siblingDrop(false)
    return asChild(target)
  }

  // outside the topic, but close: decide by direction
  const levelY = point.y >= target.y - 14 && point.y <= target.y + target.h + 14
  const levelX = point.x >= target.x - 14 && point.x <= target.x + target.w + 14
  const asChildByDirection =
    target.dir === 'right' ? point.x > target.x + target.w && levelY
    : target.dir === 'left' ? point.x < target.x && levelY
    : target.dir === 'down' ? point.y > target.y + target.h && levelX
    : target.dir === 'list' ? point.x > target.x + 16 && point.y > target.y + target.h
    : false
  if (asChildByDirection) return asChild(target)
  const before = horizontalSiblings ? point.x < target.x + target.w / 2 : point.y < target.y + target.h / 2
  return siblingDrop(before)
}

/** Items that move together with the dragged topics (they and every visible descendant). */
export function draggedItemIds(layout: Pick<LayoutResult, 'items'>, nodes: Record<string, MindMapNode>, dragged: readonly string[]): Set<string> {
  const out = new Set<string>()
  for (const d of dragged) {
    if (layout.items[d]) out.add(d)
    for (const x of descendantsOf(nodes, d)) if (layout.items[x]) out.add(x)
  }
  return out
}
