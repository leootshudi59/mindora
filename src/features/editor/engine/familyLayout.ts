import type { MindMapNode, NodeShape } from '@/types'
import { nodeMetrics } from '@/styles/tokens'
import { readableOn } from '@/utils/color'
import { floatingIds } from '@/utils/tree'
import { attachedParentOf, offspringOf, otherParentOf, personLines, sexSymbol, spousesOf, UNNAMED } from '../model/family'
import { INDICATOR_W, type Bounds, type LayoutInput, type LayoutItem, type LayoutResult, type ResolvedStyle } from './layout'
import { measureEpoch, wrapText } from './measure'
import { getTheme, type Theme } from './themes'

/**
 * Family tree layout: one row per generation, top-down.
 *
 *  - a couple sits side by side, joined by a marriage line; with several spouses the person stands
 *    between the first two;
 *  - the children of a couple hang from the middle of its marriage line, those with an unknown other
 *    parent from the person itself;
 *  - the family of someone who married in is drawn above them, beside the main tree: branches that have
 *    one are moved to the outside, so that the lines of the two families do not cross;
 *  - every person of a generation has the same height, so rows, lines and names line up.
 */

const P = nodeMetrics.person
/** between spouses (long enough for the marriage line to be read) */
const COUPLE_GAP = 40
/** between two families of the same generation, and between the children of two unions */
const SIBLING_GAP = 28
const UNION_GAP = 48
/** between generations */
const ROW_GAP = 64

/* ------------------------------------------------------------------ */
/* Style and size of one person (memoised per node object)             */
/* ------------------------------------------------------------------ */

function personStyle(node: MindMapNode, branchColor: string, lineColor: string, theme: Theme): ResolvedStyle {
  const s = node.style ?? {}
  const shape: NodeShape = s.shape ?? 'rounded'
  const bare = shape === 'line' || shape === 'none'
  const fill = s.fill ?? (bare ? null : theme.dark ? '#2a2940' : '#ffffff')
  const border = s.border ?? (shape === 'line' || (!bare && !s.fill) ? branchColor : null)
  return {
    kind: 'main',
    shape,
    fill,
    color: s.color ?? (fill ? readableOn(fill) : theme.subText),
    border,
    borderWidth: s.borderWidth ?? 2,
    fontSize: s.fontSize ?? P.font,
    fontWeight: s.bold === undefined ? P.weight : s.bold ? 700 : 400,
    italic: !!s.italic,
    branchColor,
    radius: shape === 'pill' ? 999 : shape === 'rectangle' ? 2 : bare ? 4 : P.radius,
    padX: P.padX,
    padY: P.padY,
    line: {
      color: s.line?.color ?? lineColor,
      scale: s.line?.width ? s.line.width / nodeMetrics.branch.sub : 1,
      shape: s.line?.shape ?? 'elbow',
      dash: s.line?.dash ?? 'solid',
    },
  }
}

interface Resolved {
  key: string
  style: ResolvedStyle
  w: number
  h: number
  lines: string[]
  details: string[]
}
const cache = new WeakMap<MindMapNode, Resolved>()

function resolvePerson(node: MindMapNode, branchColor: string, lineColor: string, theme: Theme, text: string, epoch: number): Resolved {
  const key = `${branchColor}|${lineColor}|${theme.id}|${epoch}`
  const live = text !== node.text
  const hit = cache.get(node)
  if (hit && hit.key === key && !live) return hit
  const style = personStyle(node, branchColor, lineColor, theme)
  const side = (node.icon ? nodeMetrics.iconSize + 8 : 0) + (node.link ? INDICATOR_W : 0) + (node.notes ? INDICATOR_W : 0)
  const room = P.maxWidth - style.padX * 2 - side
  // the ♂ / ♀ symbol closes the last line of the name, without ever wrapping alone
  const symbol = sexSymbol(node.person)
  const symbolW = symbol ? style.fontSize * 1.25 : 0
  const name = wrapText(text.trim() ? text : UNNAMED, room - symbolW, style.fontSize, style.fontWeight, style.italic)
  const lines = symbol ? name.lines.map((l, i) => (i === name.lines.length - 1 ? `${l}\u00A0${symbol}` : l)) : name.lines
  const facts = personLines(node.person).map((l) => wrapText(l, room, P.detailFont, P.detailWeight, false))
  const details = facts.flatMap((x) => x.lines)
  const textW = Math.ceil(Math.max(name.width + symbolW, ...facts.map((x) => x.width))) + 2
  const r: Resolved = {
    key,
    style,
    w: Math.max(P.minWidth, textW + style.padX * 2 + side),
    h: Math.max(P.minHeight, Math.ceil(name.lines.length * style.fontSize * nodeMetrics.lineHeight + details.length * P.detailLine + style.padY * 2)),
    lines,
    details,
  }
  if (!live) cache.set(node, r)
  return r
}

/* ------------------------------------------------------------------ */
/* Layout                                                              */
/* ------------------------------------------------------------------ */

/** A person, their spouses, and everything below them. Offsets are relative to the block's left edge. */
interface Block {
  w: number
  /** the person itself */
  x: number
  spouses: Array<{ id: string; x: number }>
  kids: Array<{ id: string; x: number; descent: { dx: number; dy: number; bus: number } }>
}

export function computeFamilyLayout({ nodes, rootId, layout, themeId, override }: LayoutInput): LayoutResult {
  const theme = getTheme(themeId)
  const items: Record<string, LayoutItem> = {}
  const order: string[] = []
  if (!nodes[rootId]) return { items, order, bounds: { minX: -100, minY: -50, maxX: 100, maxY: 50 }, theme, layout }
  const epoch = measureEpoch()
  const neutral = theme.dark ? '#8686a7' : '#b4b4cc'

  const visibleKids = (id: string) => (nodes[id]!.collapsed ? [] : offspringOf(nodes, id))
  /** people hidden when this branch is collapsed */
  const peopleBelow = (id: string): number => {
    let c = 0
    const stack = offspringOf(nodes, id)
    while (stack.length) {
      const n = nodes[stack.pop()!]
      if (!n) continue
      c++
      stack.push(...n.children)
    }
    return c
  }

  const addTree = (treeRoot: string, treeColor: string, floating: boolean) => {
    /* ---- 1. measure, and level the height of each generation ---- */
    // depth 0 is the top of the main line; the ancestors of a spouse can be older, hence negative depths
    const rowH: Record<number, number> = {}
    /** spouses (and attached parents) with a parent drawn above them, nearest first */
    const hosts: string[] = []
    const add = (id: string, parentId: string | null, depth: number, branch: string, line: string, index: number, side: 'spouse' | 'down' | 'up' | 'center') => {
      const spouse = side === 'spouse'
      const node = nodes[id]!
      const color = node.branchColor ?? branch
      const r = resolvePerson(node, color, line, theme, override?.id === id ? override.text : node.text, epoch)
      const kids = !spouse && offspringOf(nodes, id).length > 0
      items[id] = {
        id,
        parentId,
        x: 0,
        y: 0,
        w: r.w,
        h: r.h,
        depth,
        kind: 'main',
        side,
        dir: 'down',
        lines: r.lines,
        details: r.details,
        style: r.style,
        hasChildren: kids,
        collapsed: kids && !!node.collapsed,
        descendants: kids ? peopleBelow(id) : 0,
        index,
        floating,
        treeRoot,
      }
      order.push(id)
      rowH[depth] = Math.max(rowH[depth] ?? 0, r.h)
      const up = spouse || side === 'up' ? attachedParentOf(nodes, id) : undefined
      if (up) {
        const c = theme.palette[(offspringOf(nodes, treeRoot).length + hosts.length) % theme.palette.length]!
        hosts.push(id)
        add(up, id, depth - 1, c, c, 0, 'up')
      }
      if (spouse) return
      spousesOf(nodes, id).forEach((s, i) => add(s, id, depth, color, line, i, 'spouse'))
      visibleKids(id).forEach((c, i) => {
        // each child of the oldest couple starts a branch with its own colour; the lines they share stay neutral
        const own = id === treeRoot ? theme.palette[i % theme.palette.length]! : color
        add(c, id, depth + 1, own, id === treeRoot ? neutral : color, i, 'down')
      })
    }
    add(treeRoot, null, 0, treeColor, neutral, 0, 'center')
    const rowY: Record<number, number> = { 0: 0 }
    for (let d = 1; d in rowH; d++) rowY[d] = rowY[d - 1]! + rowH[d - 1]! + ROW_GAP
    for (let d = -1; d in rowH; d--) rowY[d] = rowY[d + 1]! - ROW_GAP - rowH[d]!

    /* ---- 2. blocks, bottom-up ---- */
    /** Is there, in this branch, someone who married in with their own family? */
    const outside = new Map<string, boolean>()
    const hasOutside = (id: string): boolean => {
      const known = outside.get(id)
      if (known !== undefined) return known
      const r = spousesOf(nodes, id).some((s) => attachedParentOf(nodes, s)) || visibleKids(id).some(hasOutside)
      outside.set(id, r)
      return r
    }
    /** Which edge of the drawing a branch can reach (where the family of a spouse has room). */
    const edge = new Map<string, 'left' | 'right' | 'both'>([[treeRoot, 'both']])

    const blocks = new Map<string, Block>()
    const blockOf = (id: string): Block => {
      const done = blocks.get(id)
      if (done) return done
      const it = items[id]!
      const H = rowH[it.depth]!
      const spouses = spousesOf(nodes, id)
      const myEdge = edge.get(id) ?? 'right'
      const own = spouses.some((s) => attachedParentOf(nodes, s))

      // the couple's row: a lone spouse on the right; from two on, the first one goes to the left
      const row = spouses.length > 1 || (own && myEdge === 'left') ? [spouses[0]!, id, ...spouses.slice(1)] : [id, ...spouses]
      const at = new Map<string, number>()
      let rowW = 0
      for (const m of row) {
        at.set(m, rowW)
        rowW += items[m]!.w + COUPLE_GAP
      }
      rowW -= COUPLE_GAP
      const personX = at.get(id)!

      // unions from left to right, each with the point its children hang from
      const unions: Array<{ x: number; dy: number; ids: string[] }> = []
      const kids = visibleKids(id)
      const middleOf = (s: string) => (at.get(s)! > personX ? at.get(s)! - COUPLE_GAP / 2 : at.get(s)! + items[s]!.w + COUPLE_GAP / 2)
      for (const s of spouses) unions.push({ x: middleOf(s), dy: H / 2, ids: kids.filter((c) => otherParentOf(nodes, c) === s) })
      unions.push({ x: personX + it.w / 2, dy: H, ids: kids.filter((c) => otherParentOf(nodes, c) === null) })
      const wide = kids.filter(hasOutside)
      wide.forEach((c, i) => {
        if (myEdge !== 'both') edge.set(c, myEdge)
        else edge.set(c, kids.length === 1 ? 'both' : i === 0 && wide.length > 1 ? 'left' : 'right')
      })
      const rank = (c: string) => (!hasOutside(c) ? 0 : edge.get(c) === 'left' ? -1 : 1)
      for (const u of unions) u.ids.sort((a, b) => rank(a) - rank(b))
      const active = unions.filter((u) => u.ids.length).sort((a, b) => a.x - b.x)

      const placed: Block['kids'] = []
      let cx = 0
      active.forEach((u, i) => {
        if (i > 0) cx += UNION_GAP - SIBLING_GAP
        // parallel unions run on slightly different heights so that their lines never merge
        const bus = H + ROW_GAP / 2 + (i - (active.length - 1) / 2) * 12
        for (const c of u.ids) {
          placed.push({ id: c, x: cx, descent: { dx: u.x - personX, dy: u.dy, bus } })
          cx += blockOf(c).w + SIBLING_GAP
        }
      })
      const kidsW = Math.max(0, cx - SIBLING_GAP)
      if (it.side === 'up') {
        // the branch to the person this parent is attached to, on its own height so that it never merges with another family's
        const host = it.parentId!
        const co = otherParentOf(nodes, host)
        const u = unions[co ? spouses.indexOf(co) : unions.length - 1]!
        const bus = H + ROW_GAP / 2 - 10 - 8 * (hosts.indexOf(host) % 2)
        it.descent = { dx: u.x - personX, dy: u.dy, bus }
        for (const k of placed) if (u.ids.includes(k.id)) k.descent.bus = bus
      }

      // centre the parents above their children
      let shift = 0
      let left = 0
      if (placed.length) {
        const centre = (k: { id: string; x: number }) => k.x + blockOf(k.id).x + items[k.id]!.w / 2
        const mid = (centre(placed[0]!) + centre(placed[placed.length - 1]!)) / 2
        left = mid - (active[0]!.x + active[active.length - 1]!.x) / 2
        shift = Math.max(0, -left)
        left += shift
      }
      for (const k of placed) k.x += shift
      const b: Block = { w: Math.max(left + rowW, shift + kidsW), x: left + personX, spouses: spouses.map((s) => ({ id: s, x: left + at.get(s)! })), kids: placed }
      blocks.set(id, b)
      return b
    }

    /* ---- 3. positions, top-down ---- */
    const place = (id: string, x: number) => {
      const it = items[id]!
      const b = blockOf(id)
      const put = (i: LayoutItem, px: number) => {
        i.x = px
        i.y = rowY[i.depth]!
        i.h = rowH[i.depth]!
      }
      put(it, x + b.x)
      for (const s of b.spouses) put(items[s.id]!, x + s.x)
      for (const k of b.kids) {
        items[k.id]!.descent = k.descent
        place(k.id, x + k.x)
      }
    }
    place(treeRoot, 0)

    /* ---- 4. the families of those who married in, one after the other, outside what is already there ---- */
    const extent: Record<number, { l: number; r: number }> = {}
    const membersOf = (id: string): string[] => [id, ...spousesOf(nodes, id), ...visibleKids(id).flatMap(membersOf)]
    const extentOf = (ids: string[]) => {
      const e: typeof extent = {}
      for (const id of ids) {
        const { depth: d, x, w } = items[id]!
        e[d] = { l: Math.min(e[d]?.l ?? Infinity, x), r: Math.max(e[d]?.r ?? -Infinity, x + w) }
      }
      return e
    }
    const occupy = (ids: string[]) => {
      for (const [d, e] of Object.entries(extentOf(ids))) {
        const cur = extent[Number(d)]
        extent[Number(d)] = cur ? { l: Math.min(cur.l, e.l), r: Math.max(cur.r, e.r) } : e
      }
    }
    const main = new Set(membersOf(treeRoot))
    occupy([...main])
    // nearest generations first: a family is placed before the families of its own members
    const queue = hosts.filter((h) => main.has(h))
    for (let host = queue.shift(); host; host = queue.shift()) {
      const h = items[host]!
      const top = attachedParentOf(nodes, host)!
      const t = items[top]!
      const partner = h.side === 'spouse' ? items[h.parentId!]! : undefined
      if (partner) edge.set(top, h.x < partner.x ? 'left' : 'right')
      else edge.set(top, edge.get(host) ?? 'right')
      place(top, 0)
      const people = membersOf(top)
      const couple = [top, ...spousesOf(nodes, top)]
      const kin = visibleKids(top)
      const box = extentOf(people)
      const centre = h.x + h.w / 2
      const wanted = centre - (t.x + t.descent!.dx)
      let toRight = wanted
      let toLeft = wanted
      for (const [d, e] of Object.entries(box)) {
        const taken = extent[Number(d)]
        if (!taken) continue
        toRight = Math.max(toRight, taken.r + UNION_GAP - e.l)
        toLeft = Math.min(toLeft, taken.l - UNION_GAP - e.r)
      }
      const costR = toRight - wanted
      const costL = wanted - toLeft
      const goLeft = costL < costR || (costL === costR && edge.get(top) === 'left')
      const move = goLeft ? toLeft : toRight
      for (const id of people) items[id]!.x += move
      if (kin.length) {
        // centre the couple above all its children, the one who married out included, as far as there is room
        const far = kin.map((c) => items[c]!.x + items[c]!.w / 2)
        const mid = (centre + (goLeft ? Math.min(...far) : Math.max(...far))) / 2
        let slide = mid - (t.x + t.descent!.dx)
        const row = extentOf(couple)[t.depth]!
        const taken = extent[t.depth]
        if (taken) slide = goLeft ? Math.min(slide, taken.l - UNION_GAP - row.r) : Math.max(slide, taken.r + UNION_GAP - row.l)
        for (const id of couple) items[id]!.x += slide
      }
      occupy(people)
      const added = new Set(people)
      queue.push(...hosts.filter((x) => added.has(x)))
    }

    // the oldest person sits on the origin, or where a floating tree was put
    const top = items[treeRoot]!
    const pos = floating ? (nodes[treeRoot]!.position ?? { x: 0, y: 0 }) : { x: -top.w / 2, y: -top.h / 2 }
    const dx = pos.x - top.x
    const dy = pos.y - top.y
    for (const id of order) {
      const it = items[id]!
      if (it.treeRoot !== treeRoot) continue
      it.x += dx
      it.y += dy
    }
  }

  addTree(rootId, theme.rootFill, false)
  floatingIds(nodes, rootId).forEach((f, i) => addTree(f, theme.palette[i % theme.palette.length]!, true))

  const bounds: Bounds = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity }
  for (const id of order) {
    const it = items[id]!
    bounds.minX = Math.min(bounds.minX, it.x)
    bounds.minY = Math.min(bounds.minY, it.y)
    bounds.maxX = Math.max(bounds.maxX, it.x + it.w)
    bounds.maxY = Math.max(bounds.maxY, it.y + it.h + (it.collapsed ? 30 : 0))
  }
  return { items, order, bounds, theme, layout }
}
