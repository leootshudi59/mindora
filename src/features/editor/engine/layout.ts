import type { BranchLayout, BranchLineStyle, DashStyle, LineShape, MindMapLayout, MindMapNode, NodeShape, ThemeId } from '@/types'
import { nodeMetrics } from '@/styles/tokens'
import { readableOn } from '@/utils/color'
import { floatingIds } from '@/utils/tree'
import { computeFamilyLayout } from './familyLayout'
import { imageOf } from '../model/media'
import { IMAGE_GAP, measureEpoch, measureNode, type NodeKind } from './measure'
import { getTheme, type Theme } from './themes'

/* ------------------------------------------------------------------ */
/* Types                                                               */
/* ------------------------------------------------------------------ */

export interface ResolvedLine {
  color: string
  /** Multiplier applied to the default stroke widths (1 = default). */
  scale: number
  shape: LineShape
  dash: DashStyle
}

export interface ResolvedStyle {
  kind: NodeKind
  shape: NodeShape
  fill: string | null
  color: string
  border: string | null
  borderWidth: number
  fontSize: number
  fontWeight: number
  italic: boolean
  branchColor: string
  radius: number
  padX: number
  padY: number
  line: ResolvedLine
}

/** Where a topic sits relative to its parent (decides which side the incoming branch attaches to). */
export type Side = 'left' | 'right' | 'down' | 'list' | 'center' | 'spouse' | 'up'
/** Direction in which the children of a topic grow. */
export type Dir = 'right' | 'left' | 'down' | 'list' | 'both'

export interface LayoutItem {
  id: string
  parentId: string | null
  x: number
  y: number
  w: number
  h: number
  /** 0 = central topic, 1 = first-level (and floating) topics, … */
  depth: number
  kind: NodeKind
  side: Side
  /** Direction its own children grow in. */
  dir: Dir
  lines: string[]
  style: ResolvedStyle
  hasChildren: boolean
  collapsed: boolean
  /** descendants count (all levels) */
  descendants: number
  /** index among siblings */
  index: number
  floating: boolean
  /** Id of the top of the tree (central topic or floating topic) the item belongs to. */
  treeRoot: string
  /** Image of the topic, above a row (icon, text, indicators) of the given size — see `contentBoxes`. */
  image?: { w: number; h: number; rowW: number; rowH: number }
  /** Family tree only: the facts written under the name (possibly none). Its presence marks a person. */
  details?: string[]
  /** Family tree only, on a spouse who is not next to its partner: the line goes over whoever is in between. */
  over?: boolean
  /** Family tree only, on a spouse: what is drawn on the line of the couple — wedding rings, and a stroke through a union that ended. */
  knot?: { married: boolean; ended: boolean; color: string; fill: string }
  /**
   * Family tree only: where the branch to a child leaves its parents, relative to the parent's top-left corner.
   * On a parent attached above its child (`side: 'up'`), it is relative to that parent itself.
   */
  descent?: { dx: number; dy: number; bus: number }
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
  layout: MindMapLayout
}

interface Box {
  x: number
  y: number
  w: number
  h: number
}

/** Where the image and the row with the text go inside a topic (without an image, the row is the whole topic). */
export function contentBoxes(it: LayoutItem): { image: Box | null; row: Box } {
  const im = it.image
  if (!im) return { image: null, row: it }
  const top = it.y + (it.h - im.h - (im.rowH ? IMAGE_GAP + im.rowH : 0)) / 2
  const cx = it.x + it.w / 2
  const w = im.rowW + it.style.padX * 2
  return { image: { x: cx - im.w / 2, y: top, w: im.w, h: im.h }, row: { x: cx - w / 2, y: top + im.h + (im.rowH ? IMAGE_GAP : 0), w, h: im.rowH } }
}

export interface LayoutInput {
  nodes: Record<string, MindMapNode>
  rootId: string
  layout: MindMapLayout
  themeId: ThemeId
  /** live text while a topic is being edited */
  override?: { id: string; text: string } | null
}

/* ------------------------------------------------------------------ */
/* Style resolution (memoised per node object)                         */
/* ------------------------------------------------------------------ */

const kindOfDepth = (d: number): NodeKind => (d === 0 ? 'root' : d === 1 ? 'main' : 'sub')

/** Width reserved on the right of a topic for its note / link indicators. */
export const INDICATOR_W = 18

/** Very round shapes would cut the corners of an image. */
export const IMAGE_RADIUS = 20

const dirOfLayout = (l: BranchLayout): Dir => (l === 'right' ? 'right' : l === 'left' ? 'left' : l === 'org' ? 'down' : 'list')

function resolveLine(s: BranchLineStyle | undefined, dir: Dir, branchColor: string): ResolvedLine {
  return {
    color: s?.color ?? branchColor,
    scale: s?.width ? s.width / nodeMetrics.branch.sub : 1,
    shape: s?.shape ?? (dir === 'list' ? 'elbow' : 'curve'),
    dash: s?.dash ?? 'solid',
  }
}

function resolveStyle(node: MindMapNode, depth: number, branchColor: string, theme: Theme, inDir: Dir): ResolvedStyle {
  const kind = kindOfDepth(depth)
  const m = nodeMetrics[kind]
  const s = node.style ?? {}
  const orgSub = inDir === 'down' && kind === 'sub'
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

  const radius = shape === 'pill' ? 999 : shape === 'rectangle' ? 2 : shape === 'line' || shape === 'none' ? 4 : m.radius

  return {
    kind,
    shape,
    fill,
    color,
    border,
    borderWidth: s.borderWidth ?? 2,
    fontSize: s.fontSize ?? m.font,
    fontWeight: s.bold === undefined ? m.weight : s.bold ? 700 : 400,
    italic: !!s.italic,
    branchColor,
    radius,
    padX: shape === 'line' && !fill ? m.padX : Math.max(m.padX, 12),
    padY: m.padY,
    line: resolveLine(s.line, inDir, branchColor),
  }
}

interface Resolved {
  key: string
  style: ResolvedStyle
  w: number
  h: number
  lines: string[]
  image?: LayoutItem['image']
}
/** Style + text measurement only depend on the node object and a few context values. */
const resolvedCache = new WeakMap<MindMapNode, Resolved>()

function resolveNode(node: MindMapNode, depth: number, branchColor: string, theme: Theme, inDir: Dir, text: string, epoch: number, live: boolean): Resolved {
  const key = `${depth}|${branchColor}|${theme.id}|${inDir === 'down' ? 'd' : inDir === 'list' ? 'l' : 'h'}|${epoch}`
  const hit = resolvedCache.get(node)
  if (hit && hit.key === key && !live) return hit
  const style = resolveStyle(node, depth, branchColor, theme, inDir)
  const image = imageOf(node)
  if (image) style.radius = Math.min(style.radius, IMAGE_RADIUS)
  const mt = measureNode({
    text,
    kind: style.kind,
    fontSize: style.fontSize,
    weight: style.fontWeight,
    italic: style.italic,
    padX: style.padX,
    padY: style.padY,
    hasIcon: !!node.icon,
    extraRight: (node.link ? INDICATOR_W : 0) + (node.notes ? INDICATOR_W : 0),
    image,
    live,
  })
  const r: Resolved = { key, style, w: mt.w, h: mt.h, lines: mt.lines, ...(image ? { image: { w: image.width, h: image.height, rowW: mt.rowW, rowH: mt.rowH } } : {}) }
  if (!live) resolvedCache.set(node, r)
  return r
}

/* ------------------------------------------------------------------ */
/* Layout                                                              */
/* ------------------------------------------------------------------ */

interface Block {
  /** size of the whole subtree */
  w: number
  h: number
  /** top-left of the topic inside the block */
  ox: number
  oy: number
  /** offsets of the children's blocks */
  kids: Array<{ id: string; dx: number; dy: number }>
}

const gapY = (childDepth: number) => (childDepth <= 1 ? nodeMetrics.gapY.root : childDepth === 2 ? nodeMetrics.gapY.main : nodeMetrics.gapY.sub)
const gapX = (childDepth: number) => (childDepth <= 1 ? nodeMetrics.gapX.root : childDepth === 2 ? nodeMetrics.gapX.main : nodeMetrics.gapX.sub)
const orgGapX = (childDepth: number) => (childDepth <= 1 ? 40 : 24)
const orgGapY = (childDepth: number) => (childDepth <= 1 ? 64 : 44)
const LIST_INDENT = 28
const LIST_GAP = 8

export function computeLayout(input: LayoutInput): LayoutResult {
  if (input.layout === 'family') return computeFamilyLayout(input)
  const { nodes, rootId, layout, themeId, override } = input
  const theme = getTheme(themeId)
  const items: Record<string, LayoutItem> = {}
  const order: string[] = []
  const root = nodes[rootId]
  if (!root) return { items, order, bounds: { minX: -100, minY: -50, maxX: 100, maxY: 50 }, theme, layout }

  const epoch = measureEpoch()

  /** Visible children (collapsed branches hide theirs). */
  const kids = (id: string): string[] => {
    const n = nodes[id]!
    return n.collapsed ? [] : n.children.filter((c) => nodes[c])
  }
  const countDesc = (id: string): number => {
    let c = 0
    const stack = [...nodes[id]!.children]
    while (stack.length) {
      const n = nodes[stack.pop()!]
      if (!n) continue
      c++
      for (const g of n.children) stack.push(g)
    }
    return c
  }

  /** Direction in which the children of the central topic grow. */
  const rootDir: Dir = layout === 'map' || layout === 'manual' ? 'both' : layout === 'org' ? 'down' : layout === 'list' ? 'list' : layout === 'left' ? 'left' : 'right'

  /* ---- 1. resolve styles + measure (visible topics only) -------------- */
  /** `inDir` = direction the parent grows its children in (what the topic "sits in"). */
  const walk = (id: string, depth: number, branchColor: string, index: number, parentId: string | null, inDir: Dir, floating: boolean, treeRoot: string) => {
    const node = nodes[id]!
    const color = node.branchColor ?? branchColor
    const live = override?.id === id
    const text = live ? override!.text : node.text
    const r = resolveNode(node, depth, color, theme, inDir, text, epoch, live)
    const dir: Dir = node.layout ? dirOfLayout(node.layout) : inDir === 'both' && depth > 0 ? 'right' : inDir
    items[id] = {
      id,
      parentId,
      x: 0,
      y: 0,
      w: r.w,
      h: r.h,
      depth,
      kind: r.style.kind,
      side: 'center',
      dir,
      lines: r.lines,
      ...(r.image ? { image: r.image } : {}),
      style: r.style,
      hasChildren: node.children.length > 0,
      collapsed: !!node.collapsed && node.children.length > 0,
      descendants: countDesc(id),
      index,
      floating,
      treeRoot,
    }
    order.push(id)
    kids(id).forEach((c, i) => {
      // first-level branches pick their colour from the theme palette
      const childColor = depth === 0 ? (nodes[c]!.branchColor ?? theme.palette[i % theme.palette.length]!) : color
      walk(c, depth + 1, childColor, i, id, dir, floating, treeRoot)
    })
  }

  walk(rootId, 0, theme.rootFill, 0, null, rootDir, false, rootId)
  items[rootId]!.dir = nodes[rootId]!.layout ? dirOfLayout(nodes[rootId]!.layout!) : rootDir

  const floating = floatingIds(nodes, rootId)
  const firstLevelCount = kids(rootId).length
  floating.forEach((fid, i) => {
    const n = nodes[fid]!
    const fdir: Dir = n.layout ? dirOfLayout(n.layout) : layout === 'left' ? 'left' : layout === 'org' ? 'down' : layout === 'list' ? 'list' : 'right'
    const color = n.branchColor ?? theme.palette[(firstLevelCount + i) % theme.palette.length]!
    walk(fid, 1, color, i, null, fdir, true, fid)
  })

  /** Re-point the growth direction of a subtree (left-side branches grow leftwards). */
  const redirect = (id: string, dir: Dir) => {
    const d: Dir = nodes[id]!.layout ? dirOfLayout(nodes[id]!.layout!) : dir
    items[id]!.dir = d
    for (const c of kids(id)) redirect(c, d)
  }

  /* ---- 2. blocks: size of every subtree, bottom-up -------------------- */
  const sideOf = new Map<string, 'left' | 'right'>()
  const blocks = new Map<string, Block>()
  const blockOf = (id: string): Block => {
    const hit = blocks.get(id)
    if (hit) return hit
    const it = items[id]!
    const cs = kids(id)
    let b: Block
    if (!cs.length) {
      b = { w: it.w, h: it.h, ox: 0, oy: 0, kids: [] }
    } else if (it.dir === 'down') {
      // org chart: children side by side under the topic
      const ks: Block['kids'] = []
      let cx = 0
      let rowH = 0
      cs.forEach((c, i) => {
        const cb = blockOf(c)
        if (i > 0) cx += orgGapX(items[c]!.depth)
        ks.push({ id: c, dx: cx, dy: 0 })
        cx += cb.w
        rowH = Math.max(rowH, cb.h)
      })
      const centre = (k: { id: string; dx: number }) => k.dx + blockOf(k.id).ox + items[k.id]!.w / 2
      let nx = (centre(ks[0]!) + centre(ks[ks.length - 1]!)) / 2 - it.w / 2
      const shift = Math.max(0, -nx)
      nx += shift
      const dy = it.h + orgGapY(items[cs[0]!]!.depth)
      for (const k of ks) {
        k.dx += shift
        k.dy = dy
      }
      b = { w: Math.max(nx + it.w, shift + cx), h: dy + rowH, ox: nx, oy: 0, kids: ks }
    } else if (it.dir === 'list') {
      // indented list: children stacked under the topic
      let cy = it.h + LIST_GAP
      let w = it.w
      const ks: Block['kids'] = []
      for (const c of cs) {
        const cb = blockOf(c)
        ks.push({ id: c, dx: LIST_INDENT, dy: cy })
        cy += cb.h + LIST_GAP
        w = Math.max(w, LIST_INDENT + cb.w)
      }
      b = { w, h: cy - LIST_GAP, ox: 0, oy: 0, kids: ks }
    } else if (it.dir === 'both') {
      // central topic: a group on each side, vertically centred on the topic
      const rightIds = cs.filter((c) => sideOf.get(c) !== 'left')
      const leftIds = cs.filter((c) => sideOf.get(c) === 'left')
      const stack = (ids: string[]) => ids.reduce((acc, c, i) => acc + blockOf(c).h + (i > 0 ? gapY(1) : 0), 0)
      const rH = stack(rightIds)
      const lH = stack(leftIds)
      const H = Math.max(it.h, rH, lH)
      const rW = rightIds.length ? Math.max(...rightIds.map((c) => blockOf(c).w)) + gapX(1) : 0
      const lW = leftIds.length ? Math.max(...leftIds.map((c) => blockOf(c).w)) + gapX(1) : 0
      const ks: Block['kids'] = []
      let ry = (H - rH) / 2
      for (const c of rightIds) {
        ks.push({ id: c, dx: lW + it.w + gapX(1), dy: ry })
        ry += blockOf(c).h + gapY(1)
      }
      // clockwise reading order: the left side runs bottom → top
      let ly = (H - lH) / 2
      for (const c of [...leftIds].reverse()) {
        const cb = blockOf(c)
        ks.push({ id: c, dx: lW - gapX(1) - cb.w, dy: ly })
        ly += cb.h + gapY(1)
      }
      b = { w: lW + it.w + rW, h: H, ox: lW, oy: (H - it.h) / 2, kids: ks }
    } else {
      // 'right' | 'left': horizontal tidy tree
      const right = it.dir === 'right'
      const ks: Block['kids'] = []
      let cy = 0
      let widest = 0
      cs.forEach((c, i) => {
        const cb = blockOf(c)
        if (i > 0) cy += gapY(items[c]!.depth)
        ks.push({ id: c, dx: 0, dy: cy })
        cy += cb.h
        widest = Math.max(widest, cb.w + gapX(items[c]!.depth))
      })
      const mid = (k: { id: string; dy: number }) => k.dy + blockOf(k.id).oy + items[k.id]!.h / 2
      let ny = (mid(ks[0]!) + mid(ks[ks.length - 1]!)) / 2 - it.h / 2
      const shift = Math.max(0, -ny)
      ny += shift
      const W = it.w + widest
      for (const k of ks) {
        const cb = blockOf(k.id)
        k.dy += shift
        k.dx = right ? it.w + gapX(items[k.id]!.depth) : W - it.w - gapX(items[k.id]!.depth) - cb.w
      }
      b = { w: W, h: Math.max(shift + cy, ny + it.h), ox: right ? 0 : W - it.w, oy: ny, kids: ks }
    }
    blocks.set(id, b)
    return b
  }

  // Sides of the central topic's first-level branches. Subtree *sizes* do not depend on the side
  // (it is a mirror image), so they are measured as right-hand branches first.
  if (items[rootId]!.dir === 'both') {
    const first = kids(rootId)
    const heights = first.map((c) => blockOf(c).h)
    const total = heights.reduce((a, h, i) => a + h + (i > 0 ? gapY(1) : 0), 0)
    let acc = 0
    const right: string[] = []
    const left: string[] = []
    first.forEach((c, i) => {
      const forced = nodes[c]!.side
      if (forced === 'right') right.push(c)
      else if (forced === 'left') left.push(c)
      else if (acc + heights[i]! / 2 <= total / 2) right.push(c)
      else left.push(c)
      acc += heights[i]! + gapY(1)
    })
    if (!left.length && right.length > 1 && !first.some((c) => nodes[c]!.side)) left.push(right.pop()!)
    for (const c of right) sideOf.set(c, 'right')
    for (const c of left) {
      sideOf.set(c, 'left')
      redirect(c, 'left')
      const stack = [c]
      while (stack.length) {
        const k = stack.pop()!
        blocks.delete(k)
        for (const g of kids(k)) stack.push(g)
      }
    }
  }

  /* ---- 3. absolute positions, top-down -------------------------------- */
  const assign = (id: string, x: number, y: number, parentDir: Dir | null, hint: 'left' | 'right') => {
    const it = items[id]!
    const b = blockOf(id)
    it.x = x + b.ox
    it.y = y + b.oy
    it.side = parentDir === null ? 'center' : parentDir === 'both' ? hint : parentDir
    for (const k of b.kids) assign(k.id, x + k.dx, y + k.dy, it.dir, it.dir === 'both' ? (sideOf.get(k.id) ?? 'right') : hint)
  }
  assign(rootId, 0, 0, null, 'right')
  {
    // centre the central topic on the origin
    const r = items[rootId]!
    const dx = -(r.x + r.w / 2)
    const dy = -(r.y + r.h / 2)
    const stack = [rootId]
    while (stack.length) {
      const k = stack.pop()!
      items[k]!.x += dx
      items[k]!.y += dy
      for (const c of kids(k)) stack.push(c)
    }
  }
  for (const fid of floating) assign(fid, 0, 0, null, 'right')

  /* ---- 4. manual positions -------------------------------------------- */
  // A topic with a manual position keeps it; topics without one follow their parent rigidly.
  const offsets = new Map<string, [number, number]>()
  for (const id of order) {
    if (id === rootId) continue
    const it = items[id]!
    const n = nodes[id]!
    const manual = !!n.position && ((it.floating && it.parentId === null) || layout === 'manual' || n.layoutMode === 'manual')
    const inherited = it.parentId ? offsets.get(it.parentId) : undefined
    if (manual) offsets.set(id, [n.position!.x - it.x, n.position!.y - it.y])
    else if (inherited) offsets.set(id, inherited)
  }
  for (const [id, [dx, dy]] of offsets) {
    items[id]!.x += dx
    items[id]!.y += dy
  }

  /* ---- 5. bounds -------------------------------------------------------- */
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
