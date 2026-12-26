import type { MindMap } from '@/types'
import { computeLayout, type LayoutItem, type LayoutResult } from './layout'
import { measureEpoch } from './measure'

type Source = Pick<MindMap, 'nodes' | 'rootId' | 'layout' | 'themeId'>

let last: {
  nodes: Source['nodes']
  rootId: string
  layout: string
  themeId: string
  ovId: string | null
  ovText: string | null
  epoch: number
  result: LayoutResult
} | null = null

const sameLines = (a: string[], b: string[]) => a.length === b.length && a.every((l, i) => l === b[i])

function sameItem(a: LayoutItem, b: LayoutItem): boolean {
  return (
    a.x === b.x &&
    a.y === b.y &&
    a.w === b.w &&
    a.h === b.h &&
    a.depth === b.depth &&
    a.side === b.side &&
    a.dir === b.dir &&
    a.parentId === b.parentId &&
    a.hasChildren === b.hasChildren &&
    a.collapsed === b.collapsed &&
    a.descendants === b.descendants &&
    a.index === b.index &&
    a.floating === b.floating &&
    a.treeRoot === b.treeRoot &&
    a.style === b.style &&
    a.over === b.over &&
    a.knot?.married === b.knot?.married &&
    a.knot?.ended === b.knot?.ended &&
    a.knot?.color === b.knot?.color &&
    a.knot?.fill === b.knot?.fill &&
    a.descent?.dx === b.descent?.dx &&
    a.descent?.dy === b.descent?.dy &&
    a.descent?.bus === b.descent?.bus &&
    a.image?.w === b.image?.w &&
    a.image?.h === b.image?.h &&
    a.image?.rowW === b.image?.rowW &&
    a.image?.rowH === b.image?.rowH &&
    sameLines(a.details ?? [], b.details ?? []) &&
    sameLines(a.lines, b.lines)
  )
}

/**
 * Re-uses the item objects of the previous layout when nothing about them changed, so that React
 * (`memo`) and the edge cache can skip every topic that was not affected by an edit.
 */
function stabilize(prev: LayoutResult | undefined, next: LayoutResult): LayoutResult {
  if (!prev) return next
  for (const id of next.order) {
    const p = prev.items[id]
    if (p && sameItem(p, next.items[id]!)) next.items[id] = p
  }
  return next
}

/** Single-entry memo shared by the renderer and the store's camera commands. */
export function layoutFor(map: Source, override?: { id: string; text: string } | null): LayoutResult {
  const epoch = measureEpoch()
  const ovId = override?.id ?? null
  const ovText = override?.text ?? null
  if (
    last &&
    last.nodes === map.nodes &&
    last.rootId === map.rootId &&
    last.layout === map.layout &&
    last.themeId === map.themeId &&
    last.ovId === ovId &&
    last.ovText === ovText &&
    last.epoch === epoch
  ) {
    return last.result
  }
  const result = stabilize(last?.result, computeLayout({ nodes: map.nodes, rootId: map.rootId, layout: map.layout, themeId: map.themeId, override }))
  last = { nodes: map.nodes, rootId: map.rootId, layout: map.layout, themeId: map.themeId, ovId, ovText, epoch, result }
  return result
}
