import type { MindMap, MindMapBoundary, MindMapConnection, MindMapNode, ThemeId, MindMapLayout } from '@/types'
import { SCHEMA_VERSION } from '@/types'
import { uid } from './id'

export type NodeMap = Record<string, MindMapNode>

/** The structural part of a map that operations read and rewrite. */
export interface Doc {
  rootId: string
  nodes: NodeMap
  connections: MindMapConnection[]
  boundaries: MindMapBoundary[]
}

export const docOf = (m: Pick<MindMap, 'rootId' | 'nodes' | 'connections' | 'boundaries'>): Doc => ({
  rootId: m.rootId,
  nodes: m.nodes,
  connections: m.connections,
  boundaries: m.boundaries,
})

/** Depth of a node inside its own tree (root and floating topics = 0). Iterative, safe on malformed input. */
export function depthOf(nodes: NodeMap, id: string): number {
  let d = 0
  let cur = nodes[id]
  const seen = new Set<string>()
  while (cur && cur.parentId && !seen.has(cur.id)) {
    seen.add(cur.id)
    d++
    cur = nodes[cur.parentId]
  }
  return d
}

/** Ancestors from the node's parent up to the top of its tree. */
export function ancestorsOf(nodes: NodeMap, id: string): string[] {
  const out: string[] = []
  const seen = new Set<string>([id])
  let cur = nodes[id]
  while (cur && cur.parentId && !seen.has(cur.parentId)) {
    seen.add(cur.parentId)
    out.push(cur.parentId)
    cur = nodes[cur.parentId]
  }
  return out
}

/** Top of the tree a node belongs to: the central topic or a floating topic. */
export function treeRootOf(nodes: NodeMap, id: string): string {
  const a = ancestorsOf(nodes, id)
  return a.length ? a[a.length - 1]! : id
}

/** All descendants (any depth), in no particular order. Collapsed state is ignored. */
export function descendantsOf(nodes: NodeMap, id: string): string[] {
  const out: string[] = []
  const stack = [...(nodes[id]?.children ?? [])]
  while (stack.length) {
    const cur = stack.pop()!
    out.push(cur)
    const n = nodes[cur]
    if (n) for (const c of n.children) stack.push(c)
  }
  return out
}

export function countDescendants(nodes: NodeMap, id: string): number {
  return descendantsOf(nodes, id).length
}

/** True when `id` lies in the subtree of `ancestorId` (or is that node itself). */
export function isInSubtree(nodes: NodeMap, ancestorId: string, id: string): boolean {
  if (ancestorId === id) return true
  return ancestorsOf(nodes, id).includes(ancestorId)
}

/** Drops ids that are descendants of another id of the list (keeps the top-most ones, in document order). */
export function topLevelIds(nodes: NodeMap, ids: readonly string[]): string[] {
  const set = new Set(ids)
  const out: string[] = []
  for (const id of ids) {
    if (!nodes[id]) continue
    let covered = false
    for (const a of ancestorsOf(nodes, id)) {
      if (set.has(a)) {
        covered = true
        break
      }
    }
    if (!covered && !out.includes(id)) out.push(id)
  }
  return out
}

/** Floating topics (independent trees) in display order. */
export function floatingIds(nodes: NodeMap, rootId: string): string[] {
  const out: string[] = []
  for (const id in nodes) {
    const n = nodes[id]!
    if (n.parentId === null && id !== rootId) out.push(id)
  }
  return out.sort((a, b) => nodes[a]!.order - nodes[b]!.order || (a < b ? -1 : 1))
}

/** Roots of every tree of the map: the central topic first, then the floating topics. */
export function treeRoots(nodes: NodeMap, rootId: string): string[] {
  return [rootId, ...floatingIds(nodes, rootId)]
}

/** Depth-first (document) order across all trees. `includeCollapsed=false` skips hidden descendants. */
export function dfsOrder(nodes: NodeMap, rootId: string, includeCollapsed = true, includeFloating = true): string[] {
  const out: string[] = []
  const walk = (id: string) => {
    const n = nodes[id]
    if (!n) return
    out.push(id)
    if (!includeCollapsed && n.collapsed) return
    for (const c of n.children) walk(c)
  }
  walk(rootId)
  if (includeFloating) for (const f of floatingIds(nodes, rootId)) walk(f)
  return out
}

export const nodeCount = (nodes: NodeMap): number => Object.keys(nodes).length

export function createNode(parentId: string | null, text = '', order = 0): MindMapNode {
  return { id: uid('n'), parentId, order, text, children: [], layoutMode: 'auto' }
}

/** Deep-copy a subtree with fresh ids. Returns the new nodes, the new subtree root id and the id mapping. */
export function cloneSubtree(nodes: NodeMap, id: string, newParentId: string | null): { rootId: string; nodes: NodeMap; idMap: Map<string, string> } {
  const out: NodeMap = {}
  const idMap = new Map<string, string>()
  const copy = (srcId: string, parentId: string | null, order: number): string => {
    const src = nodes[srcId]!
    const newId = uid('n')
    idMap.set(srcId, newId)
    const node: MindMapNode = { ...src, id: newId, parentId, order, children: [] }
    if (src.position) node.position = { ...src.position }
    if (src.style) node.style = { ...src.style, ...(src.style.line ? { line: { ...src.style.line } } : {}) }
    if (src.icon) node.icon = { ...src.icon }
    if (src.media) node.media = src.media.map((m) => ({ ...m }))
    if (src.person) node.person = { ...src.person }
    if (src.marriage) node.marriage = { ...src.marriage }
    if (src.ended) node.ended = { ...src.ended }
    out[newId] = node
    node.children = src.children.filter((c) => nodes[c]).map((c, i) => copy(c, newId, i))
    return newId
  }
  const rootId = copy(id, newParentId, 0)
  // a copied child points to the copy of its other parent (or still to the original when only the child was copied)
  for (const n of Object.values(out)) if (n.coParentId) n.coParentId = idMap.get(n.coParentId) ?? n.coParentId
  return { rootId, nodes: out, idMap }
}

export function createEmptyMap(
  init: Partial<Pick<MindMap, 'title' | 'folderId' | 'themeId' | 'layout'>> & { rootText?: string } = {},
): MindMap {
  const now = Date.now()
  const root = createNode(null, init.rootText ?? (init.title && init.title !== 'Untitled mind map' ? init.title : 'Central topic'))
  return {
    schemaVersion: SCHEMA_VERSION,
    id: uid('m'),
    title: init.title?.trim() || 'Untitled mind map',
    folderId: init.folderId ?? null,
    favorite: false,
    trashedAt: null,
    createdAt: now,
    updatedAt: now,
    themeId: (init.themeId ?? 'classic') as ThemeId,
    layout: (init.layout ?? 'map') as MindMapLayout,
    rootId: root.id,
    nodes: { [root.id]: root },
    connections: [],
    boundaries: [],
  }
}

/** Duplicates a whole map (fresh ids everywhere, connections and boundaries remapped). */
export function cloneMap(map: MindMap, title = `${map.title} (copy)`): MindMap {
  const now = Date.now()
  const idMap = new Map<string, string>()
  const nodes: NodeMap = {}
  for (const root of [map.rootId, ...floatingIds(map.nodes, map.rootId)]) {
    const c = cloneSubtree(map.nodes, root, null)
    Object.assign(nodes, c.nodes)
    c.idMap.forEach((v, k) => idMap.set(k, v))
  }
  const rootId = idMap.get(map.rootId)!
  const connections = map.connections
    .filter((c) => idMap.has(c.fromId) && idMap.has(c.toId))
    .map((c) => ({ ...c, id: uid('c'), fromId: idMap.get(c.fromId)!, toId: idMap.get(c.toId)! }))
  const boundaries = map.boundaries
    .map((b) => ({ ...b, id: uid('b'), nodeIds: b.nodeIds.map((n) => idMap.get(n)).filter((n): n is string => !!n) }))
    .filter((b) => b.nodeIds.length)
  return { ...map, id: uid('m'), title, rootId, nodes, connections, boundaries, favorite: false, trashedAt: null, createdAt: now, updatedAt: now }
}
