import type { MindMapNode, NodeShape } from '@/types'
import { nodeMetrics } from '@/styles/tokens'
import { readableOn } from '@/utils/color'
import { floatingIds } from '@/utils/tree'
import { offspringOf, otherParentOf, personLines, sexSymbol, spousesOf, UNNAMED } from '../model/family'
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
    const rowH: number[] = []
    const add = (id: string, parentId: string | null, depth: number, branch: string, line: string, index: number, spouse: boolean) => {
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
        side: spouse ? 'spouse' : parentId ? 'down' : 'center',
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
      if (spouse) return
      spousesOf(nodes, id).forEach((s, i) => add(s, id, depth, color, line, i, true))
      visibleKids(id).forEach((c, i) => {
        // each child of the oldest couple starts a branch with its own colour; the lines they share stay neutral
        const own = depth === 0 ? theme.palette[i % theme.palette.length]! : color
        add(c, id, depth + 1, own, depth === 0 ? neutral : color, i, false)
      })
    }
    add(treeRoot, null, 0, treeColor, neutral, 0, false)
    const rowY: number[] = []
    rowH.forEach((_, d) => (rowY[d] = d === 0 ? 0 : rowY[d - 1]! + rowH[d - 1]! + ROW_GAP))

    /* ---- 2. blocks, bottom-up ---- */
    const blocks = new Map<string, Block>()
    const blockOf = (id: string): Block => {
      const done = blocks.get(id)
      if (done) return done
      const it = items[id]!
      const H = rowH[it.depth]!
      const spouses = spousesOf(nodes, id)

      // the couple's row: a lone spouse on the right; from two on, the first one goes to the left
      const row = spouses.length > 1 ? [spouses[0]!, id, ...spouses.slice(1)] : [id, ...spouses]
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
