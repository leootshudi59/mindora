import type { LayoutItem, LayoutResult } from './layout'
import { computeEdge, type EdgeGeom } from './paths'

/** A branch only has to be re-computed when its child or its parent changed (items keep their identity otherwise). */
const cache = new WeakMap<LayoutItem, { parent: LayoutItem; geom: EdgeGeom }>()

export function edgesFor(layout: Pick<LayoutResult, 'order' | 'items'>): EdgeGeom[] {
  const out: EdgeGeom[] = []
  for (const id of layout.order) {
    const child = layout.items[id]!
    if (!child.parentId) continue
    const parent = layout.items[child.parentId]
    if (!parent) continue
    const hit = cache.get(child)
    if (hit && hit.parent === parent) {
      out.push(hit.geom)
      continue
    }
    const geom = computeEdge(child, parent)
    cache.set(child, { parent, geom })
    out.push(geom)
  }
  return out
}
