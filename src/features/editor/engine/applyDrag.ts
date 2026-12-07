import type { MindMapNode } from '@/types'
import type { AnimatedItem, AnimatedLayout } from './useAnimatedLayout'
import { draggedItemIds } from './dnd'

/** The layout as it is *drawn* while a branch is dragged: the branch follows the pointer, nothing else moves. */
export function applyDrag(layout: AnimatedLayout, nodes: Record<string, MindMapNode>, ids: readonly string[], dx: number, dy: number): AnimatedLayout {
  if (!ids.length || (!dx && !dy)) return layout
  const moving = draggedItemIds(layout, nodes, ids)
  const items: Record<string, AnimatedItem> = { ...layout.items }
  for (const id of moving) {
    const it = layout.items[id]!
    items[id] = { ...it, x: it.x + dx, y: it.y + dy }
  }
  return { ...layout, items }
}
