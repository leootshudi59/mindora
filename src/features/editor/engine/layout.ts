import type { LayoutType, MapNode, NodeShape, ThemeId } from '@/types'
import { nodeMetrics } from '@/styles/tokens'
import { readableOn } from '@/utils/color'
import { measureNode, type NodeKind } from './measure'
import { getTheme, type Theme } from './themes'

export interface ResolvedStyle {
  kind: NodeKind
  shape: NodeShape
  fill: string | null
  color: string
  border: string | null
  fontSize: number
  fontWeight: number
  italic: boolean
  branchColor: string
  radius: number
  padX: number
  padY: number
}

export type Side = 'left' | 'right' | 'down' | 'center'

export interface LayoutItem {
  id: string
  parentId: string | null
  x: number
  y: number
  w: number
  h: number
  depth: number
  kind: NodeKind
  side: Side
  lines: string[]
  style: ResolvedStyle
  hasChildren: boolean
  collapsed: boolean
  /** descendants count (all levels) */
  descendants: number
  /** index among siblings */
  index: number
}

export interface Bounds {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

export interface LayoutResult {
  items: Record<string, LayoutItem>
  /** Render / navigation order: parents before children. */
  order: string[]
  bounds: Bounds
  theme: Theme
  layout: LayoutType
}

export interface LayoutInput {
  nodes: Record<string, MapNode>
  rootId: string
  layout: LayoutType
  themeId: ThemeId
  /** live text while a topic is being edited */
  override?: { id: string; text: string } | null
}

const kindOfDepth = (d: number): NodeKind => (d === 0 ? 'root' : d === 1 ? 'main' : 'sub')

function resolveStyle(node: MapNode, depth: number, branchColor: string, theme: Theme, layout: LayoutType): ResolvedStyle {
  const kind = kindOfDepth(depth)
  const m = nodeMetrics[kind]
  const s = node.style ?? {}
  const orgSub = layout === 'org' && kind === 'sub'
  const defaultShape: NodeShape = kind === 'sub' && !orgSub ? 'line' : 'rounded'
  const shape = s.shape ?? defaultShape

  let fill: string | null = null
  if (s.fill) fill = s.fill
  else if (kind === 'root') fill = theme.rootFill
  else if (kind === 'main') fill = branchColor
  else if (orgSub) fill = theme.dark ? '#2a2940' : '#ffffff'
  if (shape === 'none' && !s.fill) fill = null
  if (shape === 'line' && !s.fill) fill = null

  let border: string | null = null
  if (s.border) border = s.border
  else if (shape === 'line') border = branchColor
  else if (orgSub && !s.fill) border = branchColor

  const color = s.color ?? (fill ? readableOn(fill) : kind === 'root' ? theme.rootText : theme.subText)

  const radius =
    shape === 'pill' ? 999 : shape === 'rectangle' ? 2 : shape === 'line' || shape === 'none' ? 4 : m.radius

  return {
    kind,
    shape,
    fill,
    color,
    border,
    fontSize: s.fontSize ?? m.font,
    fontWeight: s.bold === undefined ? m.weight : s.bold ? 700 : 400,
    italic: !!s.italic,
    branchColor,
    radius,
    padX: shape === 'line' && !fill ? m.padX : Math.max(m.padX, 12),
    padY: m.padY,
  }
}

export function computeLayout(input: LayoutInput): LayoutResult {
  const { nodes, rootId, layout, themeId, override } = input
  const theme = getTheme(themeId)
  const items: Record<string, LayoutItem> = {}
  const order: string[] = []
  const root = nodes[rootId]
  if (!root) {
    return { items, order, bounds: { minX: -100, minY: -50, maxX: 100, maxY: 50 }, theme, layout }
  }

  // ---- 1. resolve styles + measure (visible nodes only) ----
  const visibleChildren = (n: MapNode): string[] => (n.collapsed ? [] : n.children.filter((c) => nodes[c]))
  const countDesc = (id: string): number => nodes[id]!.children.reduce((acc, c) => (nodes[c] ? acc + 1 + countDesc(c) : acc), 0)

  const walk = (id: string, depth: number, branchColor: string, index: number, parentId: string | null) => {
    const node = nodes[id]!
    const color = node.branchColor ?? branchColor
    const style = resolveStyle(node, depth, color, theme, layout)
    const text = override && override.id === id ? override.text : node.text
    const mt = measureNode({
      text,
      kind: style.kind,
      fontSize: style.fontSize,
      weight: style.fontWeight,
      italic: style.italic,
      padX: style.padX,
      padY: style.padY,
      hasIcon: !!node.icon,
    })
    items[id] = {
      id,
      parentId,
      x: 0,
      y: 0,
      w: mt.w,
      h: mt.h,
      depth,
      kind: style.kind,
      side: 'right',
      lines: mt.lines,
      style,
      hasChildren: node.children.length > 0,
      collapsed: !!node.collapsed && node.children.length > 0,
      descendants: countDesc(id),
      index,
    }
    order.push(id)
    visibleChildren(node).forEach((c, i) => {
      // first-level branches pick their colour from the theme palette
      const childColor = depth === 0 ? (nodes[c]!.branchColor ?? theme.palette[i % theme.palette.length]!) : color
      walk(c, depth + 1, childColor, i, id)
    })
  }
  walk(rootId, 0, theme.rootFill, 0, null)

  const kids = (id: string) => visibleChildren(nodes[id]!)
  const gapY = (childDepth: number) => (childDepth <= 1 ? nodeMetrics.gapY.root : childDepth === 2 ? nodeMetrics.gapY.main : nodeMetrics.gapY.sub)
  const gapX = (childDepth: number) => (childDepth <= 1 ? nodeMetrics.gapX.root : childDepth === 2 ? nodeMetrics.gapX.main : nodeMetrics.gapX.sub)

  if (layout === 'org') {
    // ---- top-down tree ----
    const gx = (d: number) => (d <= 1 ? 40 : 24)
    const gy = (d: number) => (d <= 1 ? 64 : 44)
    const widthMemo = new Map<string, number>()
    const subW = (id: string): number => {
      const hit = widthMemo.get(id)
      if (hit !== undefined) return hit
      const it = items[id]!
      const cs = kids(id)
      let total = 0
      cs.forEach((c, i) => {
        total += subW(c) + (i > 0 ? gx(items[c]!.depth) : 0)
      })
      const v = Math.max(it.w, total)
      widthMemo.set(id, v)
      return v
    }
    const place = (id: string, xLeft: number, y: number) => {
      const it = items[id]!
      const cs = kids(id)
      const sw = subW(id)
      it.side = id === rootId ? 'center' : 'down'
      it.y = y
      if (!cs.length) {
        it.x = xLeft + (sw - it.w) / 2
        return
      }
      let total = 0
      cs.forEach((c, i) => (total += subW(c) + (i > 0 ? gx(items[c]!.depth) : 0)))
      let cx = xLeft + (sw - total) / 2
      cs.forEach((c) => {
        place(c, cx, y + it.h + gy(items[c]!.depth))
        cx += subW(c) + gx(items[c]!.depth)
      })
      const first = items[cs[0]!]!
      const last = items[cs[cs.length - 1]!]!
      it.x = (first.x + first.w / 2 + last.x + last.w / 2) / 2 - it.w / 2
    }
    place(rootId, 0, 0)
    const r = items[rootId]!
    const dx = -(r.x + r.w / 2)
    const dy = -(r.y + r.h / 2)
    for (const id of order) {
      items[id]!.x += dx
      items[id]!.y += dy
    }
  } else {
    // ---- horizontal tidy tree (map / right / left) ----
    const heightMemo = new Map<string, number>()
    const subH = (id: string): number => {
      const hit = heightMemo.get(id)
      if (hit !== undefined) return hit
      const it = items[id]!
      const cs = kids(id)
      let total = 0
      cs.forEach((c, i) => (total += subH(c) + (i > 0 ? gapY(items[c]!.depth) : 0)))
      const v = Math.max(it.h, total)
      heightMemo.set(id, v)
      return v
    }
    const blockH = (ids: string[]) => ids.reduce((acc, c, i) => acc + subH(c) + (i > 0 ? gapY(items[c]!.depth) : 0), 0)

    const placeSub = (id: string, side: 'left' | 'right', anchorX: number, yTop: number) => {
      // anchorX = x of the parent's outer edge
      const it = items[id]!
      const sh = subH(id)
      it.side = side
      it.x = side === 'right' ? anchorX + gapX(it.depth) : anchorX - gapX(it.depth) - it.w
      const cs = kids(id)
      if (!cs.length) {
        it.y = yTop + (sh - it.h) / 2
        return
      }
      const total = blockH(cs)
      let cy = yTop + (sh - total) / 2
      const edgeX = side === 'right' ? it.x + it.w : it.x
      cs.forEach((c) => {
        placeSub(c, side, edgeX, cy)
        cy += subH(c) + gapY(items[c]!.depth)
      })
      const first = items[cs[0]!]!
      const last = items[cs[cs.length - 1]!]!
      const mid = (first.y + first.h / 2 + last.y + last.h / 2) / 2
      it.y = mid - it.h / 2
    }

    const r = items[rootId]!
    r.side = 'center'
    r.x = -r.w / 2
    r.y = -r.h / 2

    const firstLevel = kids(rootId)
    let right: string[] = []
    let left: string[] = []
    if (layout === 'right') right = firstLevel
    else if (layout === 'left') left = firstLevel
    else {
      const total = blockH(firstLevel)
      let acc = 0
      firstLevel.forEach((c) => {
        const h = subH(c)
        if (acc + h / 2 <= total / 2) right.push(c)
        else left.push(c)
        acc += h + gapY(1)
      })
      if (!left.length && right.length > 1) left.push(right.pop()!)
    }
    // clockwise reading: left side runs bottom → top
    const leftOrdered = [...left].reverse()

    const placeGroup = (ids: string[], side: 'left' | 'right') => {
      if (!ids.length) return
      const total = blockH(ids)
      let cy = -total / 2
      const edge = side === 'right' ? r.x + r.w : r.x
      ids.forEach((c) => {
        placeSub(c, side, edge, cy)
        cy += subH(c) + gapY(1)
      })
    }
    placeGroup(right, 'right')
    placeGroup(leftOrdered, 'left')
  }

  // ---- bounds ----
  const bounds: Bounds = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity }
  for (const id of order) {
    const it = items[id]!
    bounds.minX = Math.min(bounds.minX, it.x)
    bounds.minY = Math.min(bounds.minY, it.y)
    bounds.maxX = Math.max(bounds.maxX, it.x + it.w + (it.collapsed ? 28 : 0))
    bounds.maxY = Math.max(bounds.maxY, it.y + it.h)
  }
  return { items, order, bounds, theme, layout }
}
