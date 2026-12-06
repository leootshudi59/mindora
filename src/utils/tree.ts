import type { MapNode, MindMap } from '@/types'
import { uid } from './id'

export type NodeMap = Record<string, MapNode>

/** Depth of a node (root = 0). */
export function depthOf(nodes: NodeMap, id: string): number {
  let d = 0
  let cur = nodes[id]
  while (cur && cur.parentId) {
    d++
    cur = nodes[cur.parentId]
  }
  return d
}

/** Ancestors from the node's parent up to the root. */
export function ancestorsOf(nodes: NodeMap, id: string): string[] {
  const out: string[] = []
  let cur = nodes[id]
  while (cur && cur.parentId) {
    out.push(cur.parentId)
    cur = nodes[cur.parentId]
  }
  return out
}

export function descendantsOf(nodes: NodeMap, id: string): string[] {
  const out: string[] = []
  const stack = [...(nodes[id]?.children ?? [])]
  while (stack.length) {
    const cur = stack.pop()!
    out.push(cur)
    const n = nodes[cur]
    if (n) stack.push(...n.children)
  }
  return out
}

export function countDescendants(nodes: NodeMap, id: string): number {
  return descendantsOf(nodes, id).length
}

/** Depth-first (document) order, honouring nothing — used by outline / export. */
export function dfsOrder(nodes: NodeMap, rootId: string, includeCollapsed = true): string[] {
  const out: string[] = []
  const walk = (id: string) => {
    const n = nodes[id]
    if (!n) return
    out.push(id)
    if (!includeCollapsed && n.collapsed) return
    n.children.forEach(walk)
  }
  walk(rootId)
  return out
}

/** Deep-copy a subtree with fresh ids. Returns the new nodes and the new subtree root id. */
export function cloneSubtree(nodes: NodeMap, id: string, newParentId: string | null): { rootId: string; nodes: NodeMap } {
  const out: NodeMap = {}
  const copy = (srcId: string, parentId: string | null): string => {
    const src = nodes[srcId]!
    const newId = uid('n')
    out[newId] = { ...src, id: newId, parentId, children: [] }
    out[newId]!.children = src.children.map((c) => copy(c, newId))
    return newId
  }
  const rootId = copy(id, newParentId)
  return { rootId, nodes: out }
}

export function createNode(parentId: string | null, text = ''): MapNode {
  return { id: uid('n'), parentId, text, children: [] }
}

export function createEmptyMap(init: Partial<Pick<MindMap, 'title' | 'folderId' | 'themeId' | 'layout'>> = {}): MindMap {
  const now = Date.now()
  const root = createNode(null, init.title && init.title !== 'Untitled mind map' ? init.title : 'Central topic')
  return {
    id: uid('m'),
    title: init.title?.trim() || 'Untitled mind map',
    folderId: init.folderId ?? null,
    favorite: false,
    trashedAt: null,
    createdAt: now,
    updatedAt: now,
    themeId: init.themeId ?? 'classic',
    layout: init.layout ?? 'map',
    rootId: root.id,
    nodes: { [root.id]: root },
  }
}

export function cloneMap(map: MindMap): MindMap {
  const { rootId, nodes } = cloneSubtree(map.nodes, map.rootId, null)
  const now = Date.now()
  return { ...map, id: uid('m'), title: `${map.title} (copy)`, rootId, nodes, favorite: false, trashedAt: null, createdAt: now, updatedAt: now }
}
