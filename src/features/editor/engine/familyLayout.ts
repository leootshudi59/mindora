import type { MindMapNode, NodeShape } from '@/types'
import { marriageColor, nodeMetrics } from '@/styles/tokens'
import { readableOn } from '@/utils/color'
import { floatingIds } from '@/utils/tree'
import { attachedParentOf, offspringOf, otherParentOf, personLines, sexSymbol, spousesOf, UNNAMED } from '../model/family'
import { imageOf } from '../model/media'
import { arrangeFamily, assignLanes, COUPLE_GAP, placeFamily, type Arrangement, type Shape } from './familyArrange'
import { IMAGE_RADIUS, INDICATOR_W, type Bounds, type LayoutInput, type LayoutItem, type LayoutResult, type ResolvedStyle } from './layout'
import { IMAGE_GAP, measureEpoch, wrapText } from './measure'
import { getTheme, type Theme } from './themes'

/**
 * Family tree layout: one row per generation, top-down.
 *
 *  - a couple sits side by side, joined by a marriage line; with several spouses the person stands
 *    between the first two;
 *  - the children of a couple hang from the middle of its marriage line, those with an unknown other
 *    parent from the person itself;
 *  - the family of someone who married in is drawn above them, beside the main tree;
 *  - when lines would cross, brothers and sisters, spouses and families are drawn in another order
 *    (see `familyArrange.ts`; the order in the file does not change), and lines that would run over each
 *    other get different heights;
 *  - every person of a generation has the same height, so rows, lines and names line up.
 */

const P = nodeMetrics.person
/** between generations */
const ROW_GAP = 64
/** between two horizontal lines that run in the same space */
const LANE_GAP = 14

/**
 * The arrangement only depends on who is related to whom, so it is kept until that changes: typing a name,
 * dragging or zooming neither searches again nor moves anyone around.
 */
const arrangements = new Map<string, Arrangement>()
const MAX_ARRANGEMENTS = 60
function arrangementFor(shape: Shape): Arrangement {
  const key = JSON.stringify(shape)
  const found = arrangements.get(key) ?? arrangeFamily(shape)
  arrangements.delete(key)
  arrangements.set(key, found) // most recently used last
  if (arrangements.size > MAX_ARRANGEMENTS) arrangements.delete(arrangements.keys().next().value!)
  return found
}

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
  image?: LayoutItem['image']
}
const cache = new WeakMap<MindMapNode, Resolved>()

function resolvePerson(node: MindMapNode, branchColor: string, lineColor: string, theme: Theme, text: string, epoch: number): Resolved {
  const key = `${branchColor}|${lineColor}|${theme.id}|${epoch}`
  const live = text !== node.text
  const hit = cache.get(node)
  if (hit && hit.key === key && !live) return hit
  const style = personStyle(node, branchColor, lineColor, theme)
  const image = imageOf(node)
  if (image) style.radius = Math.min(style.radius, IMAGE_RADIUS)
  const side = (node.icon ? nodeMetrics.iconSize + 8 : 0) + (node.link ? INDICATOR_W : 0) + (node.notes ? INDICATOR_W : 0)
  const room = P.maxWidth - style.padX * 2 - side
  // the ♂ / ♀ symbol closes the last line of the name, without ever wrapping alone
  const symbol = sexSymbol(node.person)
  const symbolW = symbol ? style.fontSize * 1.25 : 0
  const name = wrapText(text.trim() ? text : UNNAMED, room - symbolW, style.fontSize, style.fontWeight, style.italic)
  const lines = symbol ? name.lines.map((l, i) => (i === name.lines.length - 1 ? `${l}\u00A0${symbol}` : l)) : name.lines
  const facts = personLines(node.person, node).map((l) => wrapText(l, room, P.detailFont, P.detailWeight, false))
  const details = facts.flatMap((x) => x.lines)
  const textW = Math.ceil(Math.max(name.width + symbolW, ...facts.map((x) => x.width))) + 2
  const rowH = Math.ceil(name.lines.length * style.fontSize * nodeMetrics.lineHeight + details.length * P.detailLine)
  const r: Resolved = {
    key,
    style,
    w: Math.ceil(Math.max(P.minWidth, textW + style.padX * 2 + side, image ? image.width + style.padY * 2 : 0)),
    h: Math.ceil(Math.max(P.minHeight, rowH + style.padY * 2 + (image ? image.height + IMAGE_GAP : 0))),
    ...(image ? { image: { w: image.width, h: image.height, rowW: textW + side, rowH } } : {}),
    lines,
    details,
  }
  if (!live) cache.set(node, r)
  return r
}

/* ------------------------------------------------------------------ */
/* Layout                                                              */
/* ------------------------------------------------------------------ */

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
    let families = 0
    const add = (id: string, parentId: string | null, depth: number, branch: string, line: string, index: number, side: 'spouse' | 'down' | 'up' | 'center') => {
      const spouse = side === 'spouse'
      const node = nodes[id]!
      const color = node.branchColor ?? branch
      const r = resolvePerson(node, color, line, theme, override?.id === id ? override.text : node.text, epoch)
      const kids = offspringOf(nodes, id).length > 0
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
        ...(r.image ? { image: r.image } : {}),
        style: r.style,
        ...(spouse && (node.marriage || node.ended) ? { knot: { married: !!node.marriage, ended: !!node.ended, color: r.style.line.color, fill: theme.canvas } } : {}),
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
        const c = theme.palette[(offspringOf(nodes, treeRoot).length + families++) % theme.palette.length]!
        add(up, id, depth - 1, c, c, 0, 'up')
      }
      const spouses = spousesOf(nodes, id)
      const married = (s: string, otherwise: string) => (nodes[s]!.marriage ? marriageColor[theme.dark ? 'dark' : 'light'] : otherwise)
      if (spouse) {
        // the other unions of someone who married in, and their children, are a family of their own colour
        if (!spouses.length && !kids) return
        const c = theme.palette[(offspringOf(nodes, treeRoot).length + families++) % theme.palette.length]!
        spouses.forEach((s, i) => add(s, id, depth, c, married(s, c), i, 'spouse'))
        visibleKids(id).forEach((k, i) => add(k, id, depth + 1, c, c, i, 'down'))
        return
      }
      spouses.forEach((s, i) => add(s, id, depth, color, married(s, line), i, 'spouse'))
      visibleKids(id).forEach((c, i) => {
        // each child of the oldest couple starts a branch with its own colour; the lines they share stay neutral
        const own = id === treeRoot ? theme.palette[i % theme.palette.length]! : color
        add(c, id, depth + 1, own, id === treeRoot ? neutral : color, i, 'down')
      })
    }
    add(treeRoot, null, 0, treeColor, neutral, 0, 'center')

    /* ---- 2. who goes where along each generation ---- */
    const people = order.filter((id) => items[id]!.treeRoot === treeRoot)
    const at = new Map(people.map((id, i) => [id, i]))
    const indices = (ids: string[]) => ids.map((id) => at.get(id)!)
    const shape: Shape = {
      depth: people.map((id) => items[id]!.depth),
      spouses: people.map((id) => indices(spousesOf(nodes, id))),
      kids: people.map((id) => (indices(visibleKids(id)))),
      other: people.map((id) => at.get(otherParentOf(nodes, id) ?? '') ?? -1),
      up: people.map((id) => (items[id]!.side === 'spouse' || items[id]!.side === 'up' ? (at.get(attachedParentOf(nodes, id) ?? '') ?? -1) : -1)),
    }
    const widths = people.map((id) => items[id]!.w)
    const placement = placeFamily(shape, arrangementFor(shape), widths)
    const { lane, lanes } = assignLanes(placement, widths)

    /* ---- 3. heights: each generation is level, with more room below when many lines run there ---- */
    const gap = (d: number) => ROW_GAP + Math.max(0, (lanes.get(d) ?? 1) - 3) * LANE_GAP
    const rowY: Record<number, number> = { 0: 0 }
    for (let d = 1; d in rowH; d++) rowY[d] = rowY[d - 1]! + rowH[d - 1]! + gap(d - 1)
    for (let d = -1; d in rowH; d--) rowY[d] = rowY[d + 1]! - gap(d) - rowH[d]!
    people.forEach((id, i) => {
      const it = items[id]!
      it.x = placement.x[i]!
      it.y = rowY[it.depth]!
      it.h = rowH[it.depth]!
    })
    for (const id of people) {
      const it = items[id]!
      if (it.side !== 'spouse') continue
      const partner = items[it.parentId!]!
      if (Math.max(it.x - partner.x - partner.w, partner.x - it.x - it.w) > COUPLE_GAP + 1) it.over = true
    }
    for (const u of placement.unions) {
      const owner = items[people[u.owner]!]!
      const H = rowH[u.depth]!
      const descent = { dx: u.x - owner.x, dy: u.spouse < 0 ? H : H / 2, bus: H + gap(u.depth) / 2 + lane.get(u)! * LANE_GAP }
      // the branch to someone who married in is carried by the parent attached above them
      for (const c of u.kids) (shape.up[c] === u.owner ? owner : items[people[c]!]!).descent = descent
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
