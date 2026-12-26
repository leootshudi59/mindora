import type { MindMapConnection, MindMapNode, Point } from '@/types'
import { uid } from '@/utils/id'
import { dfsOrder, floatingIds, topLevelIds, type Doc, type NodeMap } from '@/utils/tree'
import { onlySpouse, partnerOf } from './family'
import { imageLabel } from './media'
import { setChildren, setMe, renumberFloatingTopics } from './operations'

/**
 * Copy / cut / paste of topics.
 *
 * Copied branches are kept in a portable payload (styles, notes, links, internal cross-connections…).
 * The system clipboard receives an indented plain-text outline, so pasting into any text field works and
 * pasting *plain text* into the map creates topics from its lines.
 */

export interface ClipNode {
  /** stable reference inside the payload (used by `connections`) */
  ref: number
  data: Omit<MindMapNode, 'id' | 'parentId' | 'order' | 'children'>
  children: ClipNode[]
  /** family tree: `ref` of the other parent, when it was copied too (`null` = explicitly unknown) */
  coRef?: number | null
}

export interface ClipConnection {
  from: number
  to: number
  data: Omit<MindMapConnection, 'id' | 'fromId' | 'toId'>
}

export interface ClipPayload {
  app: 'mindora'
  kind: 'topics'
  version: 1
  roots: ClipNode[]
  connections: ClipConnection[]
}

/** Builds the payload for the given topics (nested selections are collapsed to their top-most topics). */
export function extractClip(doc: Doc, ids: readonly string[]): ClipPayload | null {
  const docOrder = new Map(dfsOrder(doc.nodes, doc.rootId).map((id, i) => [id, i]))
  const roots = topLevelIds(doc.nodes, ids).sort((a, b) => docOrder.get(a)! - docOrder.get(b)!)
  if (!roots.length) return null
  let ref = 0
  const refs = new Map<string, number>()
  const withOther: Array<[ClipNode, string | null]> = []
  const walk = (id: string): ClipNode => {
    const n = doc.nodes[id]!
    const { id: _id, parentId: _p, order: _o, children, coParentId, ...data } = n
    const node: ClipNode = { ref: ref++, data: structuredCloneSafe(data), children: [] }
    refs.set(id, node.ref)
    if (coParentId !== undefined) withOther.push([node, coParentId])
    node.children = children.filter((c) => doc.nodes[c]).map(walk)
    return node
  }
  const tops = roots.map(walk)
  // copied on their own, people are pasted as children: the parents attached above them stay behind
  for (const r of tops) r.children = r.children.filter((c) => c.data.relation !== 'parent')
  for (const [node, co] of withOther) {
    const r = co === null ? null : refs.get(co)
    if (r !== undefined) node.coRef = r
  }
  const connections: ClipConnection[] = doc.connections
    .filter((c) => refs.has(c.fromId) && refs.has(c.toId))
    .map(({ id: _id, fromId, toId, ...data }) => ({ from: refs.get(fromId)!, to: refs.get(toId)!, data: structuredCloneSafe(data) }))
  return { app: 'mindora', kind: 'topics', version: 1, roots: tops, connections }
}

function structuredCloneSafe<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T
}

/** Indented outline of a payload — what lands in the system clipboard. */
export function clipToText(payload: ClipPayload): string {
  const lines: string[] = []
  const walk = (n: ClipNode, depth: number) => {
    lines.push(`${'  '.repeat(depth)}- ${(n.data.text || imageLabel(n.data)).replace(/\n+/g, ' ')}`)
    n.children.forEach((c) => walk(c, depth + 1))
  }
  payload.roots.forEach((r) => walk(r, 0))
  return lines.join('\n')
}

const BULLET = /^(?:[-*+•–]\s+|\d+[.)]\s+|#{1,6}\s+)/

/** Turns indented / bulleted plain text into topics (one per non-empty line). */
export function parseOutlineText(text: string): ClipPayload | null {
  const lines = text.replace(/\r\n?/g, '\n').split('\n').filter((l) => l.trim() !== '')
  if (!lines.length) return null
  let ref = 0
  const tops: ClipNode[] = []
  const stack: Array<{ indent: number; node: ClipNode }> = []
  for (const raw of lines) {
    const ws = /^[ \t]*/.exec(raw)![0]
    const indent = ws.replace(/\t/g, '    ').length
    const label = raw.slice(ws.length).replace(BULLET, '').trim()
    if (!label) continue
    const node: ClipNode = { ref: ref++, data: { text: label, layoutMode: 'auto' }, children: [] }
    while (stack.length && stack[stack.length - 1]!.indent >= indent) stack.pop()
    if (stack.length) stack[stack.length - 1]!.node.children.push(node)
    else tops.push(node)
    stack.push({ indent, node })
  }
  return tops.length ? { app: 'mindora', kind: 'topics', version: 1, roots: tops, connections: [] } : null
}

export interface PasteTarget {
  /** Attach under this topic… */
  parentId?: string | null
  index?: number
  /** …or create floating topics near this world position. */
  position?: Point
}

/** Inserts a payload with fresh ids. Returns the new document and the ids of the pasted top-most topics. */
export function pasteClip(doc: Doc, payload: ClipPayload, to: PasteTarget): { doc: Doc; ids: string[] } | null {
  // pasting on a spouse adds children to the couple
  const target = to.parentId ? { ...to, parentId: partnerOf(doc.nodes, to.parentId) } : to
  const other = to.parentId && target.parentId !== to.parentId ? to.parentId : target.parentId ? onlySpouse(doc.nodes, target.parentId) : undefined
  if (!payload.roots.length) return null
  let nodes: NodeMap = { ...doc.nodes }
  const refToId = new Map<number, string>()
  const make = (c: ClipNode, parentId: string | null, order: number): string => {
    const id = uid('n')
    refToId.set(c.ref, id)
    const node: MindMapNode = { ...structuredCloneSafe(c.data), id, parentId, order, children: [] }
    nodes[id] = node
    node.children = c.children.map((k, i) => make(k, id, i))
    return id
  }
  const relink = (c: ClipNode) => {
    if (c.coRef !== undefined) nodes[refToId.get(c.ref)!]!.coParentId = c.coRef === null ? null : refToId.get(c.coRef)
    c.children.forEach(relink)
  }
  const parentId = target.parentId ?? null
  const created: string[] = []
  if (parentId && nodes[parentId]) {
    const parent = nodes[parentId]!
    const at = target.index === undefined ? parent.children.length : Math.min(Math.max(0, target.index), parent.children.length)
    const newIds = payload.roots.map((r, i) => make(r, parentId, at + i))
    for (const id of newIds) {
      // pasted topics are laid out by their new parent, like any other child
      const n = { ...nodes[id]! }
      delete n.position
      delete n.side
      n.layoutMode = 'auto'
      delete n.relation // a pasted person is a child, whatever they were before
      delete n.marriage
      delete n.ended
      if (other) n.coParentId = other
      nodes[id] = n
    }
    payload.roots.forEach((r) => r.children.forEach(relink))
    nodes = setChildren(nodes, parentId, [...parent.children.slice(0, at), ...newIds, ...parent.children.slice(at)])
    nodes[parentId] = { ...nodes[parentId]!, collapsed: false }
    created.push(...newIds)
  } else {
    const base = target.position ?? { x: 0, y: 0 }
    const start = floatingIds(nodes, doc.rootId).length + 1
    payload.roots.forEach((r, i) => {
      const id = make(r, null, start + i)
      const n: MindMapNode = { ...nodes[id]!, layoutMode: 'manual', position: { x: base.x + i * 24, y: base.y + i * 24 } }
      delete n.relation
      delete n.marriage
      delete n.ended
      nodes[id] = n
      r.children.forEach(relink)
      created.push(id)
    })
  }
  // someone cut and pasted is still me; a copy is not
  const me = [...Object.values(doc.nodes), ...[...refToId.values()].map((id) => nodes[id]!)].find((n) => n.person?.isMe)
  if (me) nodes = setMe(nodes, me.id)
  nodes = renumberFloatingTopics(nodes, doc.rootId)
  const extra: MindMapConnection[] = payload.connections
    .filter((c) => refToId.has(c.from) && refToId.has(c.to))
    .map((c) => ({ ...c.data, id: uid('c'), fromId: refToId.get(c.from)!, toId: refToId.get(c.to)! }))
  return { doc: { ...doc, nodes, connections: [...doc.connections, ...extra] }, ids: created }
}

/* ------------------------------------------------------------------ */
/* In-memory clipboard                                                 */
/* ------------------------------------------------------------------ */

let last: { payload: ClipPayload; text: string } | null = null

export function rememberClip(payload: ClipPayload): string {
  const text = clipToText(payload)
  last = { payload, text }
  return text
}

/** Resolves what a paste event carries: the remembered rich payload when the text matches it, else parsed text. */
export function resolvePaste(text: string): ClipPayload | null {
  if (last && text.trim() === last.text.trim()) return last.payload
  if (!text.trim()) return last?.payload ?? null
  return parseOutlineText(text)
}

export function clearRememberedClip(): void {
  last = null
}
