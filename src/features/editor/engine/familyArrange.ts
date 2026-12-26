/**
 * Family trees: who goes where along each generation, so that the lines cross as little as possible.
 *
 * Four things can be chosen without changing what the tree says: the order of brothers and sisters, the
 * side of a spouse, the side on which the family of someone who married in is drawn, and which of those
 * families is nearer. The order entered
 * by the user is kept as long as no line crosses another; otherwise a bounded, deterministic local search
 * looks for the arrangement with the fewest crossings (then the shortest lines and the fewest changes).
 *
 * People are plain indices here: no topics, no text, no pixels but the widths.
 */

/** between spouses (long enough for the marriage line to be read) */
export const COUPLE_GAP = 40
/** between two families of the same generation, and between the children of two unions */
export const SIBLING_GAP = 28
export const UNION_GAP = 48

/** One tree. Index 0 is its top; every array is indexed by person. */
export interface Shape {
  depth: number[]
  spouses: number[][]
  /** visible children, in the order entered by the user */
  kids: number[][]
  /** the other parent, or -1 */
  other: number[]
  /** the parent attached above a person who married in, or -1 */
  up: number[]
}

export interface Arrangement {
  kids: number[][]
  /** the couple is drawn the other way round */
  flip: boolean[]
  /** side of the family attached above a person: left, right, or whichever is nearer */
  dir: Array<-1 | 0 | 1>
  /** families are placed one after the other, lowest rank first: the first ones are nearer */
  rank: number[]
}

/** Parents and the children that hang from them: one line down, one horizontal, one line per child. */
export interface Union {
  owner: number
  /** the spouse, or -1 when the children hang from the owner alone */
  spouse: number
  depth: number
  x: number
  kids: number[]
  /** extent of the horizontal line */
  l: number
  r: number
}

export interface Placement {
  /** left edge of each person */
  x: number[]
  unions: Union[]
}

/* ------------------------------------------------------------------ */
/* Horizontal placement                                                */
/* ------------------------------------------------------------------ */

interface Block {
  w: number
  /** left edge of the person inside the block */
  x: number
  row: Array<[person: number, x: number]>
  kids: Array<[person: number, x: number]>
}

/**
 * Everyone in the row of a person, from left to right, each with the person they are attached to (or -1).
 * A lone spouse goes to the right; from two on, the first one goes to the left. The other spouses of a
 * spouse follow on the outside, so that everyone is next to the person they married whenever possible.
 */
function rowOf(s: Shape, p: number, flipped: boolean): Array<[person: number, mate: number]> {
  const outward = (m: number, mate: number): Array<[number, number]> => [[m, mate], ...s.spouses[m]!.flatMap((t) => outward(t, m))]
  const [first, ...rest] = s.spouses[p]!
  const left = rest.length ? outward(first!, p).reverse() : []
  const right = (rest.length ? rest : s.spouses[p]!).flatMap((m) => outward(m, p))
  const row: Array<[number, number]> = [...left, [p, -1], ...right]
  return flipped ? row.reverse() : row
}

export function placeFamily(s: Shape, a: Arrangement, w: number[]): Placement {
  const x: number[] = Array.from({ length: s.depth.length }, () => 0)
  const unions: Union[] = []
  const blocks: Block[] = []

  const blockOf = (p: number): Block => {
    if (blocks[p]) return blocks[p]
    const line = rowOf(s, p, a.flip[p]!)
    const leftOf = new Map<number, number>()
    const row: Block['row'] = []
    let rowW = 0
    let personX = 0
    for (const [m] of line) {
      leftOf.set(m, rowW)
      if (m === p) personX = rowW
      row.push([m, rowW])
      rowW += w[m]! + COUPLE_GAP
    }
    rowW -= COUPLE_GAP

    // unions from left to right, each with the point its children hang from
    const active: Array<{ x: number; ids: number[] }> = []
    for (const [m, mate] of line) {
      const mx = leftOf.get(m)!
      const alone = a.kids[m]!.filter((c) => s.other[c] === -1)
      if (alone.length) active.push({ x: mx + w[m]! / 2, ids: alone })
      const ids = mate < 0 ? [] : a.kids[mate]!.filter((c) => s.other[c] === m)
      if (ids.length) active.push({ x: mx > leftOf.get(mate)! ? mx - COUPLE_GAP / 2 : mx + w[m]! + COUPLE_GAP / 2, ids })
    }
    active.sort((u, v) => u.x - v.x)
    const placed: Block['kids'] = []
    let cx = 0
    active.forEach((u, i) => {
      if (i > 0) cx += UNION_GAP - SIBLING_GAP
      for (const c of u.ids) {
        placed.push([c, cx])
        cx += blockOf(c).w + SIBLING_GAP
      }
    })
    // centre the parents above their children
    let shift = 0
    let left = 0
    if (placed.length) {
      const centre = ([c, bx]: [number, number]) => bx + blockOf(c).x + w[c]! / 2
      left = (centre(placed[0]!) + centre(placed[placed.length - 1]!)) / 2 - (active[0]!.x + active[active.length - 1]!.x) / 2
      shift = Math.max(0, -left)
      left += shift
    }
    const b: Block = {
      w: Math.max(left + rowW, shift + Math.max(0, cx - SIBLING_GAP)),
      x: left + personX,
      row: row.map(([m, mx]) => [m, left + mx]),
      kids: placed.map(([c, bx]) => [c, bx + shift]),
    }
    blocks[p] = b
    return b
  }

  /** Puts a person, their spouses and everything below them; returns everyone who was put. */
  const put = (p: number, at: number, out: number[] = []): number[] => {
    const b = blockOf(p)
    for (const [m, mx] of b.row) {
      x[m] = at + mx
      out.push(m)
    }
    for (const [c, bx] of b.kids) put(c, at + bx, out)
    return out
  }

  const extent = new Map<number, { l: number; r: number }>()
  const extentOf = (people: number[]) => {
    const e = new Map<number, { l: number; r: number }>()
    for (const p of people) {
      const cur = e.get(s.depth[p]!)
      if (!cur) e.set(s.depth[p]!, { l: x[p]!, r: x[p]! + w[p]! })
      else {
        cur.l = Math.min(cur.l, x[p]!)
        cur.r = Math.max(cur.r, x[p]! + w[p]!)
      }
    }
    return e
  }
  const occupy = (people: number[]) => {
    for (const [d, e] of extentOf(people)) {
      const cur = extent.get(d)
      extent.set(d, cur ? { l: Math.min(cur.l, e.l), r: Math.max(cur.r, e.r) } : e)
    }
  }
  const hang = (owner: number, spouse: number) =>
    spouse < 0 ? x[owner]! + w[owner]! / 2 : x[spouse]! > x[owner]! ? x[spouse]! - COUPLE_GAP / 2 : x[spouse]! + w[spouse]! + COUPLE_GAP / 2

  // the main line first, then the families of those who married in, each outside what is already there
  const everyone = put(0, 0)
  occupy(everyone)
  const hostOf = new Map<number, number>()
  const waiting = everyone.filter((p) => s.up[p]! >= 0)
  while (waiting.length) {
    let next = 0
    for (let i = 1; i < waiting.length; i++) if (a.rank[waiting[i]!]! < a.rank[waiting[next]!]!) next = i
    const host = waiting.splice(next, 1)[0]!
    const top = s.up[host]!
    hostOf.set(top, host)
    const people = put(top, 0)
    const centre = x[host]! + w[host]! / 2
    const wanted = centre - hang(top, s.other[host]!)
    let toRight = wanted
    let toLeft = wanted
    for (const [d, e] of extentOf(people)) {
      const taken = extent.get(d)
      if (!taken) continue
      toRight = Math.max(toRight, taken.r + UNION_GAP - e.l)
      toLeft = Math.min(toLeft, taken.l - UNION_GAP - e.r)
    }
    const goLeft = a.dir[host] ? a.dir[host]! < 0 : wanted - toLeft < toRight - wanted
    for (const p of people) x[p]! += goLeft ? toLeft : toRight
    const kin = a.kids[top]!
    if (kin.length) {
      // centre the couple above all its children, the one who married out included, as far as there is room
      const far = kin.map((c) => x[c]! + w[c]! / 2)
      let slide = (centre + (goLeft ? Math.min(...far) : Math.max(...far))) / 2 - hang(top, s.other[host]!)
      const couple = rowOf(s, top, false).map(([m]) => m)
      const taken = extent.get(s.depth[top]!)
      if (taken) {
        slide = goLeft
          ? Math.min(slide, taken.l - UNION_GAP - Math.max(...couple.map((p) => x[p]! + w[p]!)))
          : Math.max(slide, taken.r + UNION_GAP - Math.min(...couple.map((p) => x[p]!)))
      }
      for (const p of couple) x[p]! += slide
    }
    occupy(people)
    everyone.push(...people)
    waiting.push(...people.filter((p) => s.up[p]! >= 0))
  }

  for (const owner of everyone) {
    const host = hostOf.get(owner)
    const kids = host === undefined ? a.kids[owner]! : [host, ...a.kids[owner]!]
    if (!kids.length) continue
    for (const spouse of [-1, ...s.spouses[owner]!]) {
      const own = kids.filter((c) => s.other[c] === spouse)
      if (!own.length) continue
      const at = hang(owner, spouse)
      let l = at
      let r = at
      for (const c of own) {
        const cx = x[c]! + w[c]! / 2
        l = Math.min(l, cx)
        r = Math.max(r, cx)
      }
      unions.push({ owner, spouse, depth: s.depth[owner]!, x: at, kids: own, l, r })
    }
  }
  return { x, unions }
}

/* ------------------------------------------------------------------ */
/* Crossings                                                           */
/* ------------------------------------------------------------------ */

/** Lines closer than this are read as one. */
const TOUCH = 6

/** Crossings between two unions of the same generation when the horizontal line of `a` is above that of `b`. */
function crossings(a: Union, b: Union, x: number[], w: number[]): number {
  let n = b.x >= a.l - TOUCH && b.x <= a.r + TOUCH ? 1 : 0
  for (const c of a.kids) {
    const cx = x[c]! + w[c]! / 2
    if (cx >= b.l - TOUCH && cx <= b.r + TOUCH) n++
  }
  return n
}

const meet = (a: Union, b: Union) => a.l <= b.r + TOUCH && b.l <= a.r + TOUCH

function byGeneration(unions: Union[]): Map<number, Union[]> {
  const rows = new Map<number, Union[]>()
  for (const u of unions) {
    const row = rows.get(u.depth)
    if (row) row.push(u)
    else rows.set(u.depth, [u])
  }
  for (const row of rows.values()) row.sort((a, b) => a.l - b.l)
  return rows
}

export function countCrossings({ x, unions }: Placement, w: number[]): number {
  let n = 0
  for (const row of byGeneration(unions).values())
    for (let i = 0; i < row.length; i++)
      for (let j = i + 1; j < row.length && row[j]!.l <= row[i]!.r + TOUCH; j++) n += Math.min(crossings(row[i]!, row[j]!, x, w), crossings(row[j]!, row[i]!, x, w))
  return n
}

/**
 * Height of the horizontal line of each union: lines that would run over each other get different lanes,
 * in the order that crosses least. `lane` is counted from the middle of the space between two generations.
 */
export function assignLanes({ x, unions }: Placement, w: number[]): { lane: Map<Union, number>; lanes: Map<number, number> } {
  const lane = new Map<Union, number>()
  const lanes = new Map<number, number>()
  for (const [depth, row] of byGeneration(unions)) {
    let most = 1
    for (let i = 0; i < row.length; ) {
      // a group of lines that meet, directly or through others
      const group = [row[i++]!]
      let reach = group[0]!.r
      while (i < row.length && row[i]!.l <= reach + TOUCH) {
        reach = Math.max(reach, row[i]!.r)
        group.push(row[i++]!)
      }
      // insertion into the best place, one by one, from top to bottom
      const order: Union[] = []
      for (const u of group) {
        let cost = 0
        for (const o of order) if (meet(u, o)) cost += crossings(u, o, x, w)
        let best = cost
        let at = 0
        order.forEach((o, k) => {
          if (meet(u, o)) cost += crossings(o, u, x, w) - crossings(u, o, x, w)
          if (cost < best) {
            best = cost
            at = k + 1
          }
        })
        order.splice(at, 0, u)
      }
      const level = new Map<Union, number>()
      let depthOfGroup = 0
      order.forEach((u, k) => {
        let v = 0
        for (let q = 0; q < k; q++) if (meet(u, order[q]!)) v = Math.max(v, level.get(order[q]!)! + 1)
        level.set(u, v)
        depthOfGroup = Math.max(depthOfGroup, v)
      })
      for (const u of group) lane.set(u, level.get(u)! - depthOfGroup / 2)
      most = Math.max(most, depthOfGroup + 1)
    }
    lanes.set(depth, most)
  }
  return { lane, lanes }
}

/* ------------------------------------------------------------------ */
/* Search                                                              */
/* ------------------------------------------------------------------ */

/** The order entered by the user. */
export const asEntered = (s: Shape): Arrangement => ({ kids: s.kids, flip: s.depth.map(() => false), dir: s.depth.map(() => 0), rank: s.depth.map(() => 0) })

/** Every person counts for this width while searching: writing a name must never move people around. */
const NOMINAL_W = 150

export function arrangeFamily(s: Shape): Arrangement {
  const n = s.depth.length
  const w = s.depth.map(() => NOMINAL_W)
  const score = (a: Arrangement): [crossings: number, rest: number] => {
    const p = placeFamily(s, a, w)
    let rest = 0
    for (const u of p.unions) rest += u.r - u.l
    for (let i = 0; i < n; i++) {
      if (a.flip[i]) rest += 60
      const k = a.kids[i]!
      if (k !== s.kids[i]) for (let j = 0; j < k.length; j++) if (k[j] !== s.kids[i]![j]) rest += 60
    }
    return [countCrossings(p, w), rest]
  }

  let best = asEntered(s)
  let bestScore = score(best)
  if (!bestScore[0]) return best

  let budget = Math.min(2500, Math.max(60, Math.round(120_000 / n)))
  const parent: number[] = s.depth.map(() => -1)
  const partner: number[] = s.depth.map(() => -1)
  const hosts: number[] = []
  for (let i = 0; i < n; i++) {
    for (const c of s.kids[i]!) parent[c] = i
    for (const c of s.spouses[i]!) partner[c] = i
    if (s.up[i]! >= 0) hosts.push(i)
  }

  /** the person of the lineage, from anyone in their row */
  const head = (c: number) => {
    let q = c
    while (partner[q]! >= 0) q = partner[q]!
    return q
  }
  type Move = (a: Arrangement) => void
  const reorder = (a: Arrangement, p: number, c: number, to: number) => {
    const k = a.kids[p]!.filter((q) => q !== c)
    k.splice(to, 0, c)
    a.kids[p] = k
  }
  const moves: Move[] = []
  // 0. the families of the youngest first, and each of them before or after the others
  if (hosts.length > 1) {
    moves.push((a) => hosts.forEach((h) => (a.rank[h] = -s.depth[h]!)))
    for (const h of hosts) for (const to of [-1, 1]) moves.push((a) => void (a.rank[h] = to * (n + 1)))
  }
  // 1. take the branch of someone who married in to one edge of its family, with that person on the outside
  for (const h of hosts) {
    const p = partner[h]! < 0 ? -1 : head(h)
    const row = p < 0 ? [] : rowOf(s, p, false).map(([m]) => m)
    const at = row.indexOf(h) - (row.length - 1) / 2
    for (const side of [1, -1] as const) {
      moves.push((a) => {
        a.dir[h] = side
        if (p < 0) return
        a.flip[p] = at * side < 0
        for (let c = p; parent[c]! >= 0; c = head(parent[c]!)) reorder(a, parent[c]!, c, side > 0 ? a.kids[parent[c]!]!.length - 1 : 0)
      })
      moves.push((a) => {
        a.dir[h] = side
      })
    }
  }
  // 2. couples the other way round, brothers and sisters in another order, whole branches mirrored
  for (let p = 0; p < n; p++) {
    if (s.spouses[p]!.length && partner[p]! < 0) moves.push((a) => void (a.flip[p] = !a.flip[p]))
    const k = s.kids[p]!
    if (k.length < 2) continue
    for (const c of k) {
      const places = k.length <= 7 ? k.map((_, i) => i) : [0, k.length - 1]
      for (const to of places) moves.push((a) => reorder(a, p, c, to))
    }
    moves.push((a) => {
      const stack = [p]
      while (stack.length) {
        const q = stack.pop()!
        a.kids[q] = [...a.kids[q]!].reverse()
        if (s.spouses[q]!.length && partner[q]! < 0) a.flip[q] = !a.flip[q]
        stack.push(...a.kids[q]!, ...s.spouses[q]!)
      }
    })
  }

  const better = (a: [number, number], b: [number, number]) => a[0] < b[0] || (a[0] === b[0] && a[1] < b[1] - 0.5)
  const copy = (a: Arrangement): Arrangement => ({ kids: [...a.kids], flip: [...a.flip], dir: [...a.dir], rank: [...a.rank] })
  const climb = (from: Arrangement, start: [number, number]): [Arrangement, [number, number]] => {
    let cur = from
    let curScore = start
    let idle = 0
    for (let i = 0; idle < moves.length && budget > 0; i = (i + 1) % moves.length) {
      const next = copy(cur)
      moves[i]!(next)
      const sc = score(next)
      budget--
      if (better(sc, curScore)) {
        cur = next
        curScore = sc
        idle = 0
      } else idle++
    }
    return [cur, curScore]
  }
  ;[best, bestScore] = climb(best, bestScore)

  // still some crossings: shake the best arrangement and climb again (fixed sequence: same tree, same picture)
  let seed = 7
  const random = (max: number) => {
    seed = (seed * 48271) % 2147483647
    return seed % max
  }
  while (bestScore[0] > 0 && budget > 0) {
    const shaken = copy(best)
    for (let i = 0; i < 3; i++) moves[random(moves.length)]!(shaken)
    const [a, sc] = climb(shaken, score(shaken))
    budget--
    if (better(sc, bestScore)) [best, bestScore] = [a, sc]
  }
  return best
}
