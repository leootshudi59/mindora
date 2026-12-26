import type { ConnectionArrow, DashStyle, MindMapBoundary, MindMapConnection, Point } from '@/types'
import { nodeMetrics } from '@/styles/tokens'
import { COUPLE_GAP } from './familyArrange'
import type { LayoutItem, LayoutResult } from './layout'

export interface EdgeGeom {
  id: string
  /** SVG path data */
  d: string
  /** true → filled polygon (tapered), false → stroked centre line */
  filled: boolean
  strokeWidth: number
  color: string
  dasharray?: string
  /** drawn above every line, on the line of a couple: the wedding rings, then the stroke of a divorce or separation */
  knot?: { rings?: string; slash?: string; color: string; fill: string }
}

type Pt = [number, number]

const f = (n: number) => Math.round(n * 100) / 100

export const dashArray = (dash: DashStyle, width: number): string | undefined =>
  dash === 'dashed' ? `${f(width * 4 + 4)} ${f(width * 3 + 3)}` : dash === 'dotted' ? `0.1 ${f(width * 2.6 + 3)}` : undefined

/* ------------------------------------------------------------------ */
/* Bézier maths                                                        */
/* ------------------------------------------------------------------ */

function bezier(p0: Pt, p1: Pt, p2: Pt, p3: Pt, t: number): Pt {
  const u = 1 - t
  const a = u * u * u
  const b = 3 * u * u * t
  const c = 3 * u * t * t
  const d = t * t * t
  return [a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0], a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1]]
}

function bezierTangent(p0: Pt, p1: Pt, p2: Pt, p3: Pt, t: number): Pt {
  const u = 1 - t
  const x = 3 * u * u * (p1[0] - p0[0]) + 6 * u * t * (p2[0] - p1[0]) + 3 * t * t * (p3[0] - p2[0])
  const y = 3 * u * u * (p1[1] - p0[1]) + 6 * u * t * (p2[1] - p1[1]) + 3 * t * t * (p3[1] - p2[1])
  const len = Math.hypot(x, y) || 1
  return [x / len, y / len]
}

/** Filled shape that tapers from `w0` to `w1` along a cubic bezier (the MindMeister-style organic branch). */
function taperedPath(p0: Pt, p1: Pt, p2: Pt, p3: Pt, w0: number, w1: number): string {
  const steps = 36
  const left: Pt[] = []
  const right: Pt[] = []
  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    const [x, y] = bezier(p0, p1, p2, p3, t)
    const [tx, ty] = bezierTangent(p0, p1, p2, p3, t)
    // smooth-step so the thick part holds a little longer near the root
    const k = t * t * (3 - 2 * t)
    const hw = (w0 + (w1 - w0) * k) / 2
    left.push([x - ty * hw, y + tx * hw])
    right.push([x + ty * hw, y - tx * hw])
  }
  const pts = [...left, ...right.reverse()]
  return `M${pts.map((p) => `${f(p[0])},${f(p[1])}`).join('L')}Z`
}

/** Polyline with rounded corners (radius `r`), used for the elbow connectors. */
function roundedPolyline(pts: Pt[], r: number): string {
  if (pts.length < 3) return `M${f(pts[0]![0])},${f(pts[0]![1])}L${f(pts[pts.length - 1]![0])},${f(pts[pts.length - 1]![1])}`
  let d = `M${f(pts[0]![0])},${f(pts[0]![1])}`
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i - 1]!
    const b = pts[i]!
    const c = pts[i + 1]!
    const l1 = Math.hypot(b[0] - a[0], b[1] - a[1])
    const l2 = Math.hypot(c[0] - b[0], c[1] - b[1])
    const rr = Math.min(r, l1 / 2, l2 / 2)
    if (rr < 0.5) {
      d += `L${f(b[0])},${f(b[1])}`
      continue
    }
    const p1: Pt = [b[0] + ((a[0] - b[0]) / l1) * rr, b[1] + ((a[1] - b[1]) / l1) * rr]
    const p2: Pt = [b[0] + ((c[0] - b[0]) / l2) * rr, b[1] + ((c[1] - b[1]) / l2) * rr]
    d += `L${f(p1[0])},${f(p1[1])}Q${f(b[0])},${f(b[1])} ${f(p2[0])},${f(p2[1])}`
  }
  const last = pts[pts.length - 1]!
  return d + `L${f(last[0])},${f(last[1])}`
}

/* ------------------------------------------------------------------ */
/* Hierarchy branches                                                  */
/* ------------------------------------------------------------------ */

const LIST_STEM = 14

/** Outgoing anchor point of a parent for a child on `side`. */
function anchorOut(parent: LayoutItem, side: LayoutItem['side']): Pt {
  const filled = parent.style.fill !== null || parent.kind === 'root'
  const inset = filled ? 6 : 0
  if (side === 'down') return [parent.x + parent.w / 2, parent.y + parent.h - (filled ? 4 : 0)]
  if (side === 'list') return [parent.x + Math.min(LIST_STEM, parent.w / 2), parent.y + parent.h - (filled ? 2 : 0)]
  const y = parent.style.shape === 'line' && !parent.style.fill ? parent.y + parent.h : parent.y + parent.h / 2
  return side === 'right' ? [parent.x + parent.w - inset, y] : [parent.x + inset, y]
}

/** Incoming anchor of the child. */
function anchorIn(child: LayoutItem): Pt {
  if (child.side === 'down') return [child.x + child.w / 2, child.y + 4]
  const y = child.style.shape === 'line' && !child.style.fill ? child.y + child.h - 1 : child.y + child.h / 2
  const inset = child.style.fill ? 3 : 0
  if (child.side === 'list') return [child.x + inset, y]
  return child.side === 'right' ? [child.x + inset, y] : [child.x + child.w - inset, y]
}

/** Two linked rings centred on a point. */
function ringsPath(x: number, y: number): string {
  const r = 6
  const ring = (cx: number) => `M${f(cx - r)},${f(y)}a${r},${r} 0 1,0 ${2 * r},0a${r},${r} 0 1,0 ${-2 * r},0Z`
  return ring(x - 4) + ring(x + 4)
}

/** Family tree: the line between a couple, or the branch from a couple down to a child. */
function computeFamilyEdge(child: LayoutItem, parent: LayoutItem): EdgeGeom {
  const { line } = child.style
  const strokeWidth = f(nodeMetrics.branch.sub * line.scale)
  const stroked = (d: string): EdgeGeom => ({ id: child.id, d, filled: false, strokeWidth, color: line.color, dasharray: dashArray(line.dash, strokeWidth) })
  if (child.side === 'spouse' || !child.descent) {
    const right = child.x > parent.x
    const p0: Pt = [right ? parent.x + parent.w : parent.x, parent.y + parent.h / 2]
    const p1: Pt = [right ? child.x : child.x + child.w, child.y + child.h / 2]
    const hang = p1[0] + (right ? -COUPLE_GAP : COUPLE_GAP) / 2
    const from: Pt = [parent.x + parent.w * (right ? 0.8 : 0.2), parent.y]
    const geom = stroked(child.over ? roundedPolyline([from, [from[0], from[1] - 12], [hang, from[1] - 12], [hang, p1[1]], p1], 8) : roundedPolyline([p0, p1], 0))
    if (child.knot) {
      const { married, ended, color, fill } = child.knot
      const y = p1[1]
      geom.knot = { color, fill, ...(married ? { rings: ringsPath(hang, y) } : {}), ...(ended ? { slash: `M${f(hang - 6)},${f(y + 12)}L${f(hang + 6)},${f(y - 12)}` } : {}) }
    }
    return geom
  }
  // an attached parent is stored under its child, but the branch still runs from the parent down
  const [from, to] = child.side === 'up' ? [child, parent] : [parent, child]
  const p0: Pt = [from.x + child.descent.dx, from.y + child.descent.dy]
  const p3: Pt = [to.x + to.w / 2, to.y]
  const bus = from.y + child.descent.bus
  if (line.shape === 'straight') return stroked(roundedPolyline([p0, p3], 0))
  if (line.shape === 'curve') return stroked(`M${f(p0[0])},${f(p0[1])}C${f(p0[0])},${f(bus + 12)} ${f(p3[0])},${f(bus - 12)} ${f(p3[0])},${f(p3[1])}`)
  return stroked(roundedPolyline([p0, [p0[0], bus], [p3[0], bus], p3], 8))
}

export function computeEdge(child: LayoutItem, parent: LayoutItem): EdgeGeom {
  if (child.details) return computeFamilyEdge(child, parent)
  const bw = nodeMetrics.branch
  const { line } = child.style
  const p0 = anchorOut(parent, child.side)
  const p3 = anchorIn(child)
  const scale = line.scale
  const color = line.color
  const kindWidth = parent.kind === 'root' ? bw.rootEnd + 0.5 : parent.kind === 'main' ? bw.mainEnd + 0.5 : bw.sub
  const strokeWidth = f(kindWidth * scale)
  const dasharray = dashArray(line.dash, strokeWidth)
  const stroked = (d: string): EdgeGeom => ({ id: child.id, d, filled: false, strokeWidth, color, dasharray })

  if (line.shape === 'straight') return stroked(`M${f(p0[0])},${f(p0[1])}L${f(p3[0])},${f(p3[1])}`)

  if (line.shape === 'elbow') {
    let pts: Pt[]
    if (child.side === 'down') {
      const my = (p0[1] + p3[1]) / 2
      pts = [p0, [p0[0], my], [p3[0], my], p3]
    } else if (child.side === 'list') {
      pts = [p0, [p0[0], p3[1]], p3]
    } else {
      const mx = (p0[0] + p3[0]) / 2
      pts = [p0, [mx, p0[1]], [mx, p3[1]], p3]
    }
    return stroked(roundedPolyline(pts, 10))
  }

  // curve
  let p1: Pt
  let p2: Pt
  if (child.side === 'down') {
    const dy = p3[1] - p0[1]
    p1 = [p0[0], p0[1] + dy * 0.55]
    p2 = [p3[0], p3[1] - dy * 0.55]
  } else if (child.side === 'list') {
    // list: a gentle hook out of the vertical stem
    const dx = p3[0] - p0[0]
    p1 = [p0[0], p0[1] + (p3[1] - p0[1]) * 0.85]
    p2 = [p0[0] + dx * 0.3, p3[1]]
  } else {
    const dx = p3[0] - p0[0]
    p1 = [p0[0] + dx * 0.55, p0[1]]
    p2 = [p3[0] - dx * 0.55, p3[1]]
  }
  if (line.dash === 'solid' && (parent.kind === 'root' || parent.kind === 'main') && child.side !== 'list') {
    const [a, b] = parent.kind === 'root' ? [bw.rootStart, bw.rootEnd] : [bw.mainStart, bw.mainEnd]
    return { id: child.id, d: taperedPath(p0, p1, p2, p3, a * scale, b * scale), filled: true, strokeWidth: 0, color }
  }
  return stroked(`M${f(p0[0])},${f(p0[1])}C${f(p1[0])},${f(p1[1])} ${f(p2[0])},${f(p2[1])} ${f(p3[0])},${f(p3[1])}`)
}

export function computeEdges(layout: Pick<LayoutResult, 'order' | 'items'>): EdgeGeom[] {
  const out: EdgeGeom[] = []
  for (const id of layout.order) {
    const child = layout.items[id]!
    if (!child.parentId) continue
    const parent = layout.items[child.parentId]
    if (parent) out.push(computeEdge(child, parent))
  }
  return out
}

/* ------------------------------------------------------------------ */
/* Cross connections                                                   */
/* ------------------------------------------------------------------ */

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

export interface ConnectionGeom {
  id: string
  d: string
  color: string
  width: number
  dasharray?: string
  /** point of the curve at t = 0.5 — where the label and the editing handle sit */
  mid: Point
  /** quadratic control point */
  control: Point
  start: Point
  end: Point
  /** arrow-head polygons (SVG path data) */
  arrows: string[]
  label?: string
  /** rectangles of the two linked topics (for the handle that reshapes the curve) */
  a: Rect
  b: Rect
}

/** Point where the segment from the rect's centre towards `to` leaves the rect. */
export function rectEdgePoint(r: Rect, to: Point, margin = 2): Point {
  const cx = r.x + r.w / 2
  const cy = r.y + r.h / 2
  const dx = to.x - cx
  const dy = to.y - cy
  if (dx === 0 && dy === 0) return { x: cx, y: cy }
  const hw = r.w / 2 + margin
  const hh = r.h / 2 + margin
  const s = Math.min(dx !== 0 ? hw / Math.abs(dx) : Infinity, dy !== 0 ? hh / Math.abs(dy) : Infinity)
  return { x: cx + dx * s, y: cy + dy * s }
}

function arrowHead(tip: Point, from: Point, size: number): string {
  const dx = tip.x - from.x
  const dy = tip.y - from.y
  const len = Math.hypot(dx, dy) || 1
  const ux = dx / len
  const uy = dy / len
  const bx = tip.x - ux * size
  const by = tip.y - uy * size
  const hw = size * 0.55
  return `M${f(tip.x)},${f(tip.y)}L${f(bx - uy * hw)},${f(by + ux * hw)}L${f(bx + uy * hw)},${f(by - ux * hw)}Z`
}

export const DEFAULT_CONNECTION_COLOR = '#5e5e77'

/** Default (un-bent) control point: a gentle arc perpendicular to the straight line. */
export function defaultControl(a: Point, b: Point): Point {
  const mx = (a.x + b.x) / 2
  const my = (a.y + b.y) / 2
  const dx = b.x - a.x
  const dy = b.y - a.y
  const len = Math.hypot(dx, dy) || 1
  const k = Math.min(60, len * 0.18)
  return { x: mx - (dy / len) * k, y: my + (dx / len) * k }
}

export function computeConnection(c: MindMapConnection, a: Rect, b: Rect): ConnectionGeom {
  const ca: Point = { x: a.x + a.w / 2, y: a.y + a.h / 2 }
  const cb: Point = { x: b.x + b.w / 2, y: b.y + b.h / 2 }
  const base = defaultControl(ca, cb)
  const mid0 = { x: (ca.x + cb.x) / 2, y: (ca.y + cb.y) / 2 }
  const control: Point = c.bend ? { x: mid0.x + c.bend.x, y: mid0.y + c.bend.y } : base
  const start = rectEdgePoint(a, control, 3)
  const end = rectEdgePoint(b, control, 3)
  const width = c.style?.width ?? 2
  const arrow: ConnectionArrow = c.style?.arrow ?? 'end'
  const size = 9 + width * 1.2
  const arrows: string[] = []
  // pull the line back so the arrow tip, not the line, touches the topic
  const towards = (p: Point, q: Point, dist: number): Point => {
    const len = Math.hypot(q.x - p.x, q.y - p.y) || 1
    return { x: p.x + ((q.x - p.x) / len) * dist, y: p.y + ((q.y - p.y) / len) * dist }
  }
  let ds = start
  let de = end
  if (arrow === 'end' || arrow === 'both') {
    arrows.push(arrowHead(end, control, size))
    de = towards(end, control, size * 0.6)
  }
  if (arrow === 'both') {
    arrows.push(arrowHead(start, control, size))
    ds = towards(start, control, size * 0.6)
  }
  const mid: Point = { x: 0.25 * ds.x + 0.5 * control.x + 0.25 * de.x, y: 0.25 * ds.y + 0.5 * control.y + 0.25 * de.y }
  return {
    id: c.id,
    d: `M${f(ds.x)},${f(ds.y)}Q${f(control.x)},${f(control.y)} ${f(de.x)},${f(de.y)}`,
    color: c.style?.color ?? DEFAULT_CONNECTION_COLOR,
    width,
    dasharray: dashArray(c.style?.dash ?? 'solid', width),
    mid,
    control,
    start: ds,
    end: de,
    arrows,
    label: c.label,
    a: { x: a.x, y: a.y, w: a.w, h: a.h },
    b: { x: b.x, y: b.y, w: b.w, h: b.h },
  }
}

/** Where a handle dragged to `handle` (world coords) puts the curve's control point, as a stored `bend`. */
export function bendFromHandle(a: Rect, b: Rect, start: Point, end: Point, handle: Point): Point {
  const ca = { x: a.x + a.w / 2, y: a.y + a.h / 2 }
  const cb = { x: b.x + b.w / 2, y: b.y + b.h / 2 }
  const mid0 = { x: (ca.x + cb.x) / 2, y: (ca.y + cb.y) / 2 }
  // the curve's midpoint is 0.25 s + 0.5 c + 0.25 e  →  c = 2 h − (s + e) / 2
  const control = { x: 2 * handle.x - (start.x + end.x) / 2, y: 2 * handle.y - (start.y + end.y) / 2 }
  return { x: control.x - mid0.x, y: control.y - mid0.y }
}

/** Geometry of every cross connection whose two ends are currently visible. */
export function computeConnections(connections: readonly MindMapConnection[], layout: Pick<LayoutResult, 'items'>): ConnectionGeom[] {
  const out: ConnectionGeom[] = []
  for (const c of connections) {
    const a = layout.items[c.fromId]
    const b = layout.items[c.toId]
    if (a && b) out.push(computeConnection(c, a, b))
  }
  return out
}

/* ------------------------------------------------------------------ */
/* Boundaries                                                          */
/* ------------------------------------------------------------------ */

export interface BoundaryGeom {
  id: string
  rect: Rect
  color: string
  label?: string
}

const BOUNDARY_PAD = 16

/** Bounding frame of each boundary: the listed topics plus all of their visible descendants. */
export function computeBoundaries(boundaries: readonly MindMapBoundary[], layout: Pick<LayoutResult, 'items' | 'order'>, childrenOf: (id: string) => readonly string[]): BoundaryGeom[] {
  const out: BoundaryGeom[] = []
  for (const b of boundaries) {
    let minX = Infinity
    let minY = Infinity
    let maxX = -Infinity
    let maxY = -Infinity
    let first: LayoutItem | undefined
    const stack = [...b.nodeIds]
    while (stack.length) {
      const id = stack.pop()!
      const it = layout.items[id]
      if (!it) continue
      first ??= layout.items[b.nodeIds[0]!]
      minX = Math.min(minX, it.x)
      minY = Math.min(minY, it.y)
      maxX = Math.max(maxX, it.x + it.w + (it.collapsed ? 28 : 0))
      maxY = Math.max(maxY, it.y + it.h)
      for (const c of childrenOf(id)) stack.push(c) // hidden ones have no item and are skipped above
    }
    if (!Number.isFinite(minX)) continue
    const anchor = layout.items[b.nodeIds[0]!] ?? first
    out.push({
      id: b.id,
      rect: { x: minX - BOUNDARY_PAD, y: minY - BOUNDARY_PAD, w: maxX - minX + BOUNDARY_PAD * 2, h: maxY - minY + BOUNDARY_PAD * 2 },
      color: b.color ?? anchor?.style.branchColor ?? '#8686a7',
      label: b.label,
    })
  }
  return out
}
