import { nodeMetrics } from '@/styles/tokens'
import type { LayoutItem } from './layout'

export interface EdgeGeom {
  id: string
  /** SVG path data */
  d: string
  /** true → filled polygon (tapered), false → stroked centre line */
  filled: boolean
  strokeWidth: number
  color: string
}

type Pt = [number, number]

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

const f = (n: number) => Math.round(n * 100) / 100

/** Filled shape that tapers from `w0` to `w1` along a cubic bezier. */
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

/** Outgoing anchor point of a parent for a child on `side`. */
function anchorOut(parent: LayoutItem, side: LayoutItem['side']): Pt {
  const filled = parent.style.fill !== null || parent.kind === 'root'
  const inset = filled ? 6 : 0
  if (side === 'down') return [parent.x + parent.w / 2, parent.y + parent.h - (filled ? 4 : 0)]
  const y = parent.style.shape === 'line' && !parent.style.fill ? parent.y + parent.h : parent.y + parent.h / 2
  return side === 'right' ? [parent.x + parent.w - inset, y] : [parent.x + inset, y]
}

/** Incoming anchor of the child. */
function anchorIn(child: LayoutItem): Pt {
  if (child.side === 'down') return [child.x + child.w / 2, child.y + 4]
  const y = child.style.shape === 'line' && !child.style.fill ? child.y + child.h - 1 : child.y + child.h / 2
  const inset = child.style.fill ? 3 : 0
  return child.side === 'right' ? [child.x + inset, y] : [child.x + child.w - inset, y]
}

export function computeEdges(layout: { order: string[]; items: Record<string, LayoutItem> }): EdgeGeom[] {
  const out: EdgeGeom[] = []
  const bw = nodeMetrics.branch
  for (const id of layout.order) {
    const child = layout.items[id]!
    if (!child.parentId) continue
    const parent = layout.items[child.parentId]!
    const p0 = anchorOut(parent, child.side)
    const p3 = anchorIn(child)
    let p1: Pt
    let p2: Pt
    if (child.side === 'down') {
      const dy = p3[1] - p0[1]
      p1 = [p0[0], p0[1] + dy * 0.55]
      p2 = [p3[0], p3[1] - dy * 0.55]
    } else {
      const dx = p3[0] - p0[0]
      p1 = [p0[0] + dx * 0.55, p0[1]]
      p2 = [p3[0] - dx * 0.55, p3[1]]
    }
    const color = child.style.branchColor
    if (parent.kind === 'root') {
      out.push({ id, d: taperedPath(p0, p1, p2, p3, bw.rootStart, bw.rootEnd), filled: true, strokeWidth: 0, color })
    } else if (parent.kind === 'main') {
      out.push({ id, d: taperedPath(p0, p1, p2, p3, bw.mainStart, bw.mainEnd), filled: true, strokeWidth: 0, color })
    } else {
      out.push({ id, d: `M${f(p0[0])},${f(p0[1])}C${f(p1[0])},${f(p1[1])} ${f(p2[0])},${f(p2[1])} ${f(p3[0])},${f(p3[1])}`, filled: false, strokeWidth: bw.sub, color })
    }
  }
  return out
}
