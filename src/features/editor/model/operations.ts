import type {
  BranchLayout,
  ConnectionStyle,
  Marriage,
  MindMapBoundary,
  MindMapConnection,
  MindMapLayout,
  MindMapNode,
  NodeIcon,
  NodeSide,
  NodeStyle,
  PersonDetails,
  Point,
  UnionEnd,
} from '@/types'
import { uid } from '@/utils/id'
import {
  ancestorsOf,
  cloneSubtree,
  createNode,
  descendantsOf,
  floatingIds,
  isInSubtree,
  topLevelIds,
  type Doc,
  type NodeMap,
} from '@/utils/tree'
import { attachedParentOf, bloodParentOf, childrenOf, generationStep, hasOffspring, isSpouse, lineageOf, offspringOf, onlySpouse, otherParentOf, partnerOf, spousesOf, withoutMe, type Union } from './family'
import { sanitizeUrl } from './normalize'

/**
 * Pure operations on the topic tree. Every function returns **new** objects (structural sharing for
 * what did not change) and never mutates its input — which is what makes undo/redo a matter of
 * keeping references, and what lets React skip untouched topics.
 *
 * Invariants maintained by every operation (checked by `checkInvariants` in the tests):
 *  - `children` ↔ `parentId` agree, and `order` mirrors the index in `children`;
 *  - the central topic is never removed or re-parented;
 *  - a topic can never end up inside its own subtree (no cycles);
 *  - floating topics are top-level topics (`parentId === null`) with a manual position;
 *  - family trees: a spouse never has children — they hang from its partner — and only a spouse (or an attached
 *    parent) can have a parent attached above it (see `family.ts`).
 */

/* ------------------------------------------------------------------ */
/* Low-level helpers                                                   */
/* ------------------------------------------------------------------ */

/** Replaces the children of `parentId` and rewrites `parentId` + `order` of each child. */
export function setChildren(nodes: NodeMap, parentId: string, ids: string[]): NodeMap {
  const parent = nodes[parentId]!
  const out: NodeMap = { ...nodes, [parentId]: { ...parent, children: ids } }
  ids.forEach((id, i) => {
    const n = out[id]!
    if (n.order !== i || n.parentId !== parentId) out[id] = { ...n, order: i, parentId }
  })
  return out
}

/** Renumbers the floating topics 1..n (the central topic is 0). */
export function renumberFloatingTopics(nodes: NodeMap, rootId: string): NodeMap {
  let out = nodes
  floatingIds(nodes, rootId).forEach((id, i) => {
    if (out[id]!.order !== i + 1) {
      if (out === nodes) out = { ...nodes }
      out[id] = { ...out[id]!, order: i + 1 }
    }
  })
  return out
}

const without = (arr: readonly string[], id: string) => arr.filter((x) => x !== id)

/* ------------------------------------------------------------------ */
/* Creation                                                            */
/* ------------------------------------------------------------------ */

/** Family tree: a child without a stated other parent gets the one that was chosen for it. */
function withOtherParent(n: MindMapNode, co: string | null | undefined): MindMapNode {
  if (n.coParentId === co) return n
  const next = { ...n }
  if (co === undefined) delete next.coParentId
  else next.coParentId = co
  return next
}

/** The other parent of a new child of `parentId`. Under a spouse "unknown" is always explicit: without it, the child would be the couple's. */
const unionOf = (nodes: NodeMap, parentId: string, co: string | null | undefined): string | null | undefined =>
  co === undefined && isSpouse(nodes[parentId]) ? (onlySpouse(nodes, parentId) ?? null) : co

/**
 * Adds a child. On a spouse, the child is attached to the couple: it hangs from the partner and names the spouse as
 * other parent — unless `coParentId` is given, which makes it a child of `onId` itself (another union of that spouse).
 */
export function addChild(nodes: NodeMap, onId: string, text = '', opts: { index?: number; side?: NodeSide; coParentId?: string | null } = {}): { nodes: NodeMap; id: string } {
  const parentId = 'coParentId' in opts ? onId : partnerOf(nodes, onId)
  const parent = nodes[parentId]!
  const child = withOtherParent(createNode(parentId, text, 0), 'coParentId' in opts ? unionOf(nodes, parentId, opts.coParentId) : parentId !== onId ? onId : onlySpouse(nodes, parentId))
  if (opts.side) child.side = opts.side
  const at = opts.index === undefined ? parent.children.length : Math.min(Math.max(0, opts.index), parent.children.length)
  const kids = [...parent.children.slice(0, at), child.id, ...parent.children.slice(at)]
  const next: NodeMap = { ...nodes, [child.id]: child, [parentId]: { ...parent, collapsed: false } }
  return { id: child.id, nodes: setChildren(next, parentId, kids) }
}

export function addSibling(nodes: NodeMap, id: string, text = '', where: 'after' | 'before' = 'after'): { nodes: NodeMap; id: string } {
  const node = nodes[id]!
  // the central / a floating topic has no siblings
  if (!node.parentId) return addChild(nodes, id, text)
  if (node.relation) {
    // the brother or sister of someone who married in: a child of the same parents, once they are known
    const up = bloodParentOf(nodes, id)
    return up ? addChild(nodes, up, text, { coParentId: node.coParentId }) : addChild(nodes, id, text)
  }
  const parent = nodes[node.parentId]!
  const at = parent.children.indexOf(id) + (where === 'after' ? 1 : 0)
  const res = addChild(nodes, parent.id, text, { index: at, coParentId: node.coParentId })
  // a sibling stays on the same side of the central topic
  if (node.side) res.nodes[res.id] = { ...res.nodes[res.id]!, side: node.side }
  return res
}

/* ------------------------------------------------------------------ */
/* Family trees                                                        */
/* ------------------------------------------------------------------ */

/** Adds a spouse beside a person. Someone who married in can have other unions as well: before or after this one. */
export function addSpouse(nodes: NodeMap, personId: string, text = ''): { nodes: NodeMap; id: string } {
  const spouses = spousesOf(nodes, personId)
  const spouse: MindMapNode = { ...createNode(personId, text, 0), relation: 'spouse' }
  const next: NodeMap = { ...nodes, [spouse.id]: spouse }
  // the children of a first marriage must not become ambiguous when a second one is added
  if (spouses.length === 1) for (const c of childrenOf(nodes, personId)) if (next[c]!.coParentId === undefined) next[c] = withOtherParent(next[c]!, spouses[0])
  return { id: spouse.id, nodes: setChildren(next, personId, [...spouses, spouse.id, ...nodes[personId]!.children.filter((c) => !isSpouse(nodes[c]))]) }
}

/** Can a parent be added? Not when both are known. */
export function canAddParent(nodes: NodeMap, id: string): boolean {
  return !!nodes[id] && (bloodParentOf(nodes, id) === null || otherParentOf(nodes, id) === null)
}

/**
 * Adds a parent. When one is known, the new one is the missing other parent, i.e. its spouse. Above the
 * oldest person of a tree it becomes the new top of that tree; above a spouse it is attached to them.
 */
export function addParent(doc: Doc, id: string, text = ''): { doc: Doc; id: string } | null {
  if (!canAddParent(doc.nodes, id)) return null
  const n = doc.nodes[id]!
  const known = bloodParentOf(doc.nodes, id)
  if (n.relation && !known) {
    const up: MindMapNode = { ...createNode(id, text, 0), relation: 'parent' }
    return { id: up.id, doc: { ...doc, nodes: setChildren({ ...doc.nodes, [up.id]: up, [id]: withOtherParent(n, undefined) }, id, [...n.children, up.id]) } }
  }
  if (known) {
    const res = addSpouse(doc.nodes, known, text)
    return { id: res.id, doc: { ...doc, nodes: { ...res.nodes, [id]: withOtherParent(res.nodes[id]!, res.id) } } }
  }
  const parent: MindMapNode = { ...createNode(null, text, n.order), children: [id] }
  if (id !== doc.rootId) Object.assign(parent, { layoutMode: 'manual', position: { x: n.position?.x ?? 0, y: (n.position?.y ?? 0) - 120 } })
  const child: MindMapNode = { ...n, parentId: parent.id, order: 0, layoutMode: 'auto' }
  delete child.position
  return { id: parent.id, doc: { ...doc, rootId: id === doc.rootId ? parent.id : doc.rootId, nodes: { ...doc.nodes, [parent.id]: parent, [id]: child } } }
}

export function setPerson(nodes: NodeMap, id: string, patch: Partial<PersonDetails>): NodeMap {
  const n = nodes[id]
  if (!n) return nodes
  const next = { ...n }
  const person = prune({ ...n.person, ...patch })
  if (person) next.person = person
  else delete next.person
  return { ...nodes, [id]: next }
}

/** Marks a person as the user, or no one: there is only one "me" in a tree. */
export function setMe(nodes: NodeMap, id: string | null): NodeMap {
  const out = { ...nodes }
  for (const n of Object.values(nodes)) {
    if (n.id === id) out[n.id] = { ...n, person: { ...n.person, isMe: true } }
    else if (n.person?.isMe) {
      const next = { ...n, person: withoutMe(n.person) }
      if (!next.person) delete next.person
      out[n.id] = next
    }
  }
  return out
}

/** Marries a couple or edits the marriage (`null` = not married). `spouseId` is the attached spouse. */
export function setMarriage(nodes: NodeMap, spouseId: string, patch: Marriage | null): NodeMap {
  const n = nodes[spouseId]
  if (!n || !isSpouse(n)) return nodes
  const next = { ...n }
  if (patch) next.marriage = prune({ ...n.marriage, ...patch }) ?? {}
  else delete next.marriage
  return { ...nodes, [spouseId]: next }
}

/** Ends a union or edits its end (`null` = still together). `spouseId` is the attached spouse. */
export function setUnionEnd(nodes: NodeMap, spouseId: string, end: UnionEnd | null): NodeMap {
  const n = nodes[spouseId]
  if (!n || !isSpouse(n)) return nodes
  const next = { ...n }
  if (end) next.ended = prune(end) ?? {}
  else delete next.ended
  return { ...nodes, [spouseId]: next }
}

/** Says who the other parent of a child is (`null` = unknown). */
export function setOtherParent(nodes: NodeMap, childId: string, co: string | null): NodeMap {
  const n = nodes[childId]
  const parent = bloodParentOf(nodes, childId)
  if (!n || !parent || (co !== null && !spousesOf(nodes, parent).includes(co))) return nodes
  return { ...nodes, [childId]: withOtherParent(n, co) }
}

/** Gives a child to another union of the same blended family. */
export function setParents(doc: Doc, childId: string, { parent, other }: Union): NodeMap {
  const n = doc.nodes[childId]
  if (!n) return doc.nodes
  if (bloodParentOf(doc.nodes, childId) === parent) return setOtherParent(doc.nodes, childId, other)
  if (n.relation || (other !== null && !spousesOf(doc.nodes, parent).includes(other))) return doc.nodes
  return moveNodes(doc, [childId], { parentId: parent, coParentId: other })?.nodes ?? doc.nodes
}

/**
 * When spouses leave a person, their children stay — with an unknown other parent if other spouses remain.
 * The person itself is checked too: what left may have been its own attached parents.
 */
function forgetSpouses(nodes: NodeMap, personId: string, gone: ReadonlySet<string>): NodeMap {
  let out = nodes
  for (const c of [personId, ...childrenOf(nodes, personId)]) {
    const n = nodes[c]!
    if (!n.coParentId || !gone.has(n.coParentId)) continue
    const parent = bloodParentOf(nodes, c)
    const co = parent && (isSpouse(nodes[parent]) || spousesOf(nodes, parent).length) ? null : undefined
    if (out === nodes) out = { ...nodes }
    out[c] = withOtherParent(n, co)
  }
  return out
}

/** Creates a floating topic: an independent topic anywhere on the canvas. */
export function addFloating(doc: Doc, position: Point, text = ''): { nodes: NodeMap; id: string } {
  const top = floatingIds(doc.nodes, doc.rootId).length + 1
  const n: MindMapNode = { ...createNode(null, text, top), layoutMode: 'manual', position: { ...position } }
  return { id: n.id, nodes: { ...doc.nodes, [n.id]: n } }
}

/* ------------------------------------------------------------------ */
/* Deletion                                                            */
/* ------------------------------------------------------------------ */

/**
 * Removes topics together with their whole subtrees. The central topic is **never** removed.
 * Connections and boundaries that point to removed topics are dropped too.
 * Returns the id that should be selected afterwards, or `null` when nothing could be removed.
 */
export function removeNodes(doc: Doc, ids: readonly string[]): { doc: Doc; next: string } | null {
  const roots = topLevelIds(doc.nodes, ids.filter((id) => id !== doc.rootId))
  if (!roots.length) return null
  const drop = new Set<string>()
  for (const r of roots) {
    drop.add(r)
    for (const d of descendantsOf(doc.nodes, r)) drop.add(d)
  }
  // who to select next: a surviving neighbour of the first removed topic, else its parent
  const first = doc.nodes[roots[0]!]!
  let next = doc.rootId
  if (first.parentId) {
    const sibs = doc.nodes[first.parentId]!.children
    const at = sibs.indexOf(first.id)
    next = [...sibs.slice(at + 1), ...sibs.slice(0, at).reverse()].find((s) => !drop.has(s)) ?? first.parentId
  }
  let nodes: NodeMap = {}
  for (const k in doc.nodes) if (!drop.has(k)) nodes[k] = doc.nodes[k]!
  const touched = new Set(roots.map((r) => doc.nodes[r]!.parentId).filter((p): p is string => !!p))
  for (const p of touched) nodes = forgetSpouses(setChildren(nodes, p, doc.nodes[p]!.children.filter((c) => !drop.has(c))), p, drop)
  nodes = renumberFloatingTopics(nodes, doc.rootId)
  const connections = doc.connections.filter((c) => !drop.has(c.fromId) && !drop.has(c.toId))
  const boundaries = doc.boundaries
    .map((b) => ({ ...b, nodeIds: b.nodeIds.filter((n) => !drop.has(n)) }))
    .filter((b) => b.nodeIds.length)
  return { doc: { rootId: doc.rootId, nodes, connections, boundaries }, next }
}

/* ------------------------------------------------------------------ */
/* Duplication                                                         */
/* ------------------------------------------------------------------ */

/** Duplicates subtrees right after their originals. Floating topics are copied next to themselves. */
export function duplicateNodes(doc: Doc, ids: readonly string[]): { doc: Doc; ids: string[] } | null {
  const roots = topLevelIds(doc.nodes, ids.filter((id) => id !== doc.rootId)).filter((id) => !doc.nodes[id]!.relation)
  if (!roots.length) return null
  let nodes = doc.nodes
  const created: string[] = []
  const idMaps: Array<Map<string, string>> = []
  for (const id of roots) {
    const n = nodes[id]!
    const copy = cloneSubtree(nodes, id, n.parentId)
    copy.nodes = setMe(copy.nodes, null) // the copy of me is someone else
    idMaps.push(copy.idMap)
    nodes = { ...nodes, ...copy.nodes }
    if (n.parentId) {
      const sibs = nodes[n.parentId]!.children
      const at = sibs.indexOf(id) + 1
      nodes = setChildren(nodes, n.parentId, [...sibs.slice(0, at), copy.rootId, ...sibs.slice(at)])
    } else {
      const c = nodes[copy.rootId]!
      nodes = { ...nodes, [copy.rootId]: { ...c, layoutMode: 'manual', position: { x: (n.position?.x ?? 0) + 40, y: (n.position?.y ?? 0) + 40 } } }
    }
    created.push(copy.rootId)
  }
  nodes = renumberFloatingTopics(nodes, doc.rootId)
  // connections whose two ends were both copied are copied as well
  const all = new Map<string, string>()
  for (const m of idMaps) m.forEach((v, k) => all.set(k, v))
  const extra: MindMapConnection[] = doc.connections
    .filter((c) => all.has(c.fromId) && all.has(c.toId))
    .map((c) => ({ ...c, id: uid('c'), fromId: all.get(c.fromId)!, toId: all.get(c.toId)! }))
  return { doc: { ...doc, nodes, connections: [...doc.connections, ...extra] }, ids: created }
}

/* ------------------------------------------------------------------ */
/* Moving                                                              */
/* ------------------------------------------------------------------ */

export interface MoveTarget {
  parentId: string
  /** Index among the *remaining* children of the parent (after the moved topics were taken out). Default: append. */
  index?: number
  /** Side of the central topic, when the parent is the central topic. */
  side?: NodeSide
  /** Family tree: the other parent (a spouse of the parent). Default: unchanged under the same parent, else the only spouse. */
  coParentId?: string | null
}

/** Can `ids` be moved under `parentId` without creating a cycle or touching the central topic? */
export function canMoveUnder(nodes: NodeMap, rootId: string, ids: readonly string[], parentId: string): boolean {
  if (!nodes[parentId]) return false
  for (const id of ids) {
    if (id === rootId || !nodes[id]) return false
    if (isInSubtree(nodes, id, parentId)) return false // into itself or one of its own descendants
  }
  return true
}

/**
 * Moves topics (with all their descendants) under `target.parentId`. Works for attached topics and for
 * floating ones (which become part of the tree). Returns `null` when the move is not allowed.
 */
export function moveNodes(doc: Doc, ids: readonly string[], to: MoveTarget): Doc | null {
  // a couple moves as one: dragging a spouse moves its partner, dropping on a spouse targets the couple
  const moving = topLevelIds(doc.nodes, ids.map((id) => lineageOf(doc.nodes, id)))
  const parentId = 'coParentId' in to ? to.parentId : partnerOf(doc.nodes, to.parentId)
  const target: MoveTarget = parentId === to.parentId ? to : { ...to, parentId, coParentId: to.parentId }
  // attached parents stay above their child: moving them elsewhere would make no sense
  if (moving.some((id) => doc.nodes[id]?.relation === 'parent')) return null
  if (!moving.length || !canMoveUnder(doc.nodes, doc.rootId, moving, target.parentId)) return null
  let nodes = doc.nodes
  const oldParents = new Set<string>()
  for (const id of moving) {
    const p = nodes[id]!.parentId
    if (p) oldParents.add(p)
  }
  // take them out of their old parents
  for (const p of oldParents) nodes = setChildren(nodes, p, nodes[p]!.children.filter((c) => !moving.includes(c)))
  const parent = nodes[target.parentId]!
  const base = parent.children
  const at = target.index === undefined ? base.length : Math.min(Math.max(0, target.index), base.length)
  const kids = [...base.slice(0, at), ...moving, ...base.slice(at)]
  nodes = { ...nodes, [target.parentId]: { ...parent, collapsed: false } }
  for (const id of moving) {
    const n = { ...nodes[id]!, layoutMode: 'auto' as const }
    delete n.position
    if (target.side && target.parentId === doc.rootId) n.side = target.side
    else delete n.side
    const co = 'coParentId' in target ? target.coParentId : doc.nodes[id]!.parentId === target.parentId ? n.coParentId : onlySpouse(doc.nodes, target.parentId)
    nodes[id] = withOtherParent(n, unionOf(doc.nodes, target.parentId, co))
  }
  nodes = setChildren(nodes, target.parentId, kids)
  nodes = renumberFloatingTopics(nodes, doc.rootId)
  return { ...doc, nodes }
}

/** A person who becomes the top of a tree cannot keep a parent *attached*: that parent becomes the top, and so on up. */
function raiseAttachedParents(nodes: NodeMap, id: string): NodeMap {
  let out = nodes
  let cur = id
  for (let up = attachedParentOf(out, cur); up; up = attachedParentOf(out, cur)) {
    const { position, ...rest } = out[cur]!
    const top: MindMapNode = { ...out[up]!, parentId: null, order: rest.order, layoutMode: 'manual', position: { x: position?.x ?? 0, y: (position?.y ?? 0) - 120 } }
    delete top.relation
    out = setChildren({ ...out, [cur]: { ...rest, layoutMode: 'auto' }, [up]: top }, cur, without(rest.children, up))
    out = setChildren(out, up, [...top.children, cur])
    cur = up
  }
  return out
}

/** Turns an attached topic into a floating one at `position` (its subtree comes along). */
export function detachToFloating(doc: Doc, id: string, position: Point): Doc | null {
  const n = doc.nodes[id]
  if (!n || id === doc.rootId || !n.parentId) return null
  let nodes = setChildren(doc.nodes, n.parentId, without(doc.nodes[n.parentId]!.children, id))
  const f: MindMapNode = { ...nodes[id]!, parentId: null, order: floatingIds(nodes, doc.rootId).length + 1, layoutMode: 'manual', position: { ...position } }
  delete f.side
  delete f.relation
  delete f.marriage
  delete f.ended
  if (!attachedParentOf(nodes, id)) delete f.coParentId
  nodes = forgetSpouses({ ...nodes, [id]: f }, n.parentId, new Set([id, ...descendantsOf(doc.nodes, id)]))
  nodes = raiseAttachedParents(nodes, id)
  return { ...doc, nodes: renumberFloatingTopics(nodes, doc.rootId) }
}

/** Moves topics by (dx, dy) in Manual layout: positioned topics and positioned descendants follow. */
export function translatePositions(nodes: NodeMap, ids: readonly string[], dx: number, dy: number): NodeMap {
  const out = { ...nodes }
  const seen = new Set<string>()
  for (const root of ids) {
    for (const id of [root, ...descendantsOf(nodes, root)]) {
      if (seen.has(id)) continue
      seen.add(id)
      const n = out[id]!
      if (n.position) out[id] = { ...n, position: { x: n.position.x + dx, y: n.position.y + dy } }
    }
  }
  return out
}

/** Sets absolute manual positions (world px, top-left). */
export function setPositions(nodes: NodeMap, positions: Record<string, Point>): NodeMap {
  const out = { ...nodes }
  for (const [id, p] of Object.entries(positions)) {
    const n = out[id]
    if (n) out[id] = { ...n, layoutMode: 'manual', position: { x: p.x, y: p.y } }
  }
  return out
}

/** Siblings a topic can trade places with: in a family tree, those of the same couple. */
export function peersOf(nodes: NodeMap, id: string): string[] {
  const n = nodes[id]
  if (!n?.parentId || n.relation) return []
  const co = otherParentOf(nodes, id)
  return offspringOf(nodes, n.parentId).filter((c) => otherParentOf(nodes, c) === co)
}

/** Moves a topic up / down among its siblings (`peers`: in the order the user sees them). */
export function reorder(doc: Doc, id: string, delta: -1 | 1, peers = peersOf(doc.nodes, id)): Doc | null {
  const swap = peers[peers.indexOf(id) + delta]
  if (!peers.length || !swap) return null
  const parentId = doc.nodes[id]!.parentId!
  const kids = doc.nodes[parentId]!.children.map((c) => (c === id ? swap : c === swap ? id : c))
  return { ...doc, nodes: setChildren(doc.nodes, parentId, kids) }
}

export function indentNode(doc: Doc, id: string): Doc | null {
  const peers = peersOf(doc.nodes, id)
  const at = peers.indexOf(id)
  if (at <= 0) return null
  return moveNodes(doc, [id], { parentId: peers[at - 1]! })
}

export function outdentNode(doc: Doc, id: string): Doc | null {
  const node = doc.nodes[id]
  if (!node?.parentId || node.relation) return null
  const parent = doc.nodes[node.parentId]!
  const grandId = bloodParentOf(doc.nodes, parent.id)
  if (!grandId) return null
  const at = doc.nodes[grandId]!.children.indexOf(parent.id)
  return moveNodes(doc, [id], { parentId: grandId, index: at < 0 ? undefined : at + 1, coParentId: parent.coParentId })
}

/* ------------------------------------------------------------------ */
/* Content & style                                                     */
/* ------------------------------------------------------------------ */

export function patchNode(nodes: NodeMap, id: string, patch: Partial<MindMapNode>): NodeMap {
  const n = nodes[id]
  return n ? { ...nodes, [id]: { ...n, ...patch } } : nodes
}

const prune = <T extends object>(o: T): T | undefined => {
  const out = { ...o }
  for (const k of Object.keys(out) as Array<keyof T>) if (out[k] === undefined) delete out[k]
  return Object.keys(out).length ? out : undefined
}

export function patchStyle(nodes: NodeMap, ids: readonly string[], patch: Partial<Omit<NodeStyle, 'line'>> & { line?: Partial<NonNullable<NodeStyle['line']>> | null }): NodeMap {
  const out = { ...nodes }
  for (const id of ids) {
    const n = out[id]
    if (!n) continue
    const { line, ...rest } = patch
    let style: NodeStyle = { ...n.style, ...rest }
    if (line !== undefined) style = { ...style, line: line === null ? undefined : prune({ ...n.style?.line, ...line }) }
    const cleaned = prune(style)
    const next = { ...n }
    if (cleaned) next.style = cleaned
    else delete next.style
    out[id] = next
  }
  return out
}

export function resetStyle(nodes: NodeMap, ids: readonly string[]): NodeMap {
  const out = { ...nodes }
  for (const id of ids) {
    const n = out[id]
    if (!n) continue
    const next = { ...n }
    delete next.style
    delete next.branchColor
    out[id] = next
  }
  return out
}

export function setBranchColor(nodes: NodeMap, ids: readonly string[], color: string | null): NodeMap {
  const out = { ...nodes }
  for (const id of ids) {
    const n = out[id]
    if (!n) continue
    const next = { ...n }
    if (color) next.branchColor = color
    else delete next.branchColor
    out[id] = next
  }
  return out
}

export function setIcon(nodes: NodeMap, ids: readonly string[], icon: NodeIcon | null): NodeMap {
  const out = { ...nodes }
  for (const id of ids) {
    const n = out[id]
    if (!n) continue
    const next = { ...n }
    if (icon) next.icon = icon
    else delete next.icon
    out[id] = next
  }
  return out
}

export function setNotes(nodes: NodeMap, id: string, notes: string): NodeMap {
  const n = nodes[id]
  if (!n) return nodes
  const next = { ...n }
  if (notes.trim()) next.notes = notes
  else delete next.notes
  return { ...nodes, [id]: next }
}

/** Sets or clears (empty / invalid input) the hyperlink of a topic. Returns `null` for an invalid URL. */
export function setLink(nodes: NodeMap, id: string, url: string): NodeMap | null {
  const n = nodes[id]
  if (!n) return nodes
  const next = { ...n }
  if (!url.trim()) delete next.link
  else {
    const safe = sanitizeUrl(url)
    if (!safe) return null
    next.link = safe
  }
  return { ...nodes, [id]: next }
}

export function setCollapsed(nodes: NodeMap, ids: readonly string[], collapsed: boolean): NodeMap {
  const out = { ...nodes }
  for (const id of ids) {
    const n = out[id]
    if (n && hasOffspring(nodes, id) && !!n.collapsed !== collapsed) out[id] = { ...n, collapsed }
  }
  return out
}

export function setCollapsedDeep(nodes: NodeMap, id: string, collapsed: boolean, includeSelf: boolean): NodeMap {
  return setCollapsed(nodes, [...(includeSelf ? [id] : []), ...descendantsOf(nodes, id)], collapsed)
}

/** Expand every ancestor so `id` becomes visible. */
export function revealNode(nodes: NodeMap, id: string): NodeMap {
  let out = nodes
  // a spouse is visible as soon as its partner is
  for (const a of ancestorsOf(nodes, lineageOf(nodes, id))) {
    const p = out[a]!
    if (p.collapsed) out = { ...out, [a]: { ...p, collapsed: false } }
  }
  return out
}

/**
 * "Show levels": topics up to `level` stay open, deeper branches are collapsed.
 * `level = Infinity` expands everything.
 */
export function showLevels(doc: Doc, level: number): NodeMap {
  const out = { ...doc.nodes }
  const walk = (id: string, depth: number) => {
    const n = out[id]!
    const collapsed = depth >= level
    if (hasOffspring(out, id) && !!n.collapsed !== collapsed) out[id] = { ...n, collapsed }
    for (const c of n.children) walk(c, depth + generationStep(out[c]!))
  }
  walk(doc.rootId, 0)
  for (const f of floatingIds(doc.nodes, doc.rootId)) walk(f, 1)
  return out
}

/** Applies a layout to a single branch (`undefined` removes the override). */
export function setBranchLayout(nodes: NodeMap, id: string, layout: BranchLayout | undefined): NodeMap {
  const n = nodes[id]
  if (!n) return nodes
  const next = { ...n }
  if (layout) next.layout = layout
  else delete next.layout
  return { ...nodes, [id]: next }
}

/**
 * Switching the layout of the whole map never deletes anything: manual positions are kept in the data,
 * only whether they are honoured changes. Entering Manual layout pins every topic where it currently is
 * (`positions` = the positions computed by the layout engine), unless positions were stored before.
 */
export function applyMapLayout(doc: Doc, layout: MindMapLayout, positions?: Record<string, Point>): NodeMap {
  const nodes = { ...doc.nodes }
  const main = [doc.rootId, ...descendantsOf(doc.nodes, doc.rootId)]
  if (layout === 'manual') {
    const hasStored = main.some((id) => id !== doc.rootId && doc.nodes[id]!.position)
    for (const id of main) {
      if (id === doc.rootId) continue
      const n = nodes[id]!
      if (hasStored && n.position) nodes[id] = { ...n, layoutMode: 'manual' }
      else if (!hasStored && positions?.[id]) nodes[id] = { ...n, layoutMode: 'manual', position: { ...positions[id]! } }
    }
  } else {
    for (const id of main) {
      const n = nodes[id]!
      if (n.layoutMode === 'manual') nodes[id] = { ...n, layoutMode: 'auto' }
    }
  }
  return nodes
}

/* ------------------------------------------------------------------ */
/* Cross connections                                                   */
/* ------------------------------------------------------------------ */

export function addConnection(doc: Doc, fromId: string, toId: string, style?: ConnectionStyle): { doc: Doc; id: string } | null {
  if (fromId === toId || !doc.nodes[fromId] || !doc.nodes[toId]) return null
  const dup = doc.connections.find((c) => (c.fromId === fromId && c.toId === toId) || (c.fromId === toId && c.toId === fromId))
  if (dup) return null
  const c: MindMapConnection = { id: uid('c'), fromId, toId, ...(style ? { style } : {}) }
  return { doc: { ...doc, connections: [...doc.connections, c] }, id: c.id }
}

export function updateConnection(doc: Doc, id: string, patch: Partial<Omit<MindMapConnection, 'id' | 'style'>> & { style?: Partial<ConnectionStyle> | null }): Doc {
  return {
    ...doc,
    connections: doc.connections.map((c) => {
      if (c.id !== id) return c
      const { style, ...rest } = patch
      const next: MindMapConnection = { ...c, ...rest }
      if (style !== undefined) {
        const merged = style === null ? undefined : prune({ ...c.style, ...style })
        if (merged) next.style = merged
        else delete next.style
      }
      if (next.label === '' || next.label === undefined) delete next.label
      return next
    }),
  }
}

export const removeConnection = (doc: Doc, id: string): Doc => ({ ...doc, connections: doc.connections.filter((c) => c.id !== id) })

/* ------------------------------------------------------------------ */
/* Boundaries                                                          */
/* ------------------------------------------------------------------ */

export function addBoundary(doc: Doc, ids: readonly string[]): { doc: Doc; id: string } | null {
  const roots = topLevelIds(doc.nodes, ids).filter((id) => doc.nodes[id])
  if (!roots.length) return null
  const same = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x) => b.includes(x))
  if (doc.boundaries.some((b) => same(b.nodeIds, roots))) return null
  const b: MindMapBoundary = { id: uid('b'), nodeIds: roots }
  return { doc: { ...doc, boundaries: [...doc.boundaries, b] }, id: b.id }
}

export const updateBoundary = (doc: Doc, id: string, patch: Partial<Omit<MindMapBoundary, 'id'>>): Doc => ({
  ...doc,
  boundaries: doc.boundaries.map((b) => (b.id === id ? { ...b, ...patch } : b)),
})

export const removeBoundary = (doc: Doc, id: string): Doc => ({ ...doc, boundaries: doc.boundaries.filter((b) => b.id !== id) })
