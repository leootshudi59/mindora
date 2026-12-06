import type { MapNode, NodeIcon, NodeStyle } from '@/types'
import { cloneSubtree, createNode, descendantsOf, type NodeMap } from '@/utils/tree'

/** Pure tree operations — every function returns a new `nodes` object. */

export function addChild(nodes: NodeMap, parentId: string, text = ''): { nodes: NodeMap; id: string } {
  const parent = nodes[parentId]!
  const child = createNode(parentId, text)
  return {
    id: child.id,
    nodes: {
      ...nodes,
      [child.id]: child,
      [parentId]: { ...parent, collapsed: false, children: [...parent.children, child.id] },
    },
  }
}

export function addSibling(nodes: NodeMap, id: string, text = ''): { nodes: NodeMap; id: string } {
  const node = nodes[id]!
  if (!node.parentId) return addChild(nodes, id, text)
  const parent = nodes[node.parentId]!
  const sibling = createNode(parent.id, text)
  const at = parent.children.indexOf(id) + 1
  const children = [...parent.children.slice(0, at), sibling.id, ...parent.children.slice(at)]
  return { id: sibling.id, nodes: { ...nodes, [sibling.id]: sibling, [parent.id]: { ...parent, children } } }
}

/** Removes a subtree. Returns the id that should be selected afterwards. */
export function removeNode(nodes: NodeMap, id: string): { nodes: NodeMap; next: string } | null {
  const node = nodes[id]
  if (!node || !node.parentId) return null
  const parent = nodes[node.parentId]!
  const idx = parent.children.indexOf(id)
  const next = parent.children[idx + 1] ?? parent.children[idx - 1] ?? parent.id
  const drop = new Set([id, ...descendantsOf(nodes, id)])
  const out: NodeMap = {}
  for (const [k, v] of Object.entries(nodes)) if (!drop.has(k)) out[k] = v
  out[parent.id] = { ...parent, children: parent.children.filter((c) => c !== id) }
  return { nodes: out, next }
}

export function duplicateNode(nodes: NodeMap, id: string): { nodes: NodeMap; id: string } | null {
  const node = nodes[id]
  if (!node || !node.parentId) return null
  const parent = nodes[node.parentId]!
  const copy = cloneSubtree(nodes, id, parent.id)
  const at = parent.children.indexOf(id) + 1
  const children = [...parent.children.slice(0, at), copy.rootId, ...parent.children.slice(at)]
  return { id: copy.rootId, nodes: { ...nodes, ...copy.nodes, [parent.id]: { ...parent, children } } }
}

export function patchNode(nodes: NodeMap, id: string, patch: Partial<MapNode>): NodeMap {
  const n = nodes[id]
  return n ? { ...nodes, [id]: { ...n, ...patch } } : nodes
}

export function patchStyle(nodes: NodeMap, ids: string[], patch: Partial<NodeStyle>): NodeMap {
  const out = { ...nodes }
  for (const id of ids) {
    const n = out[id]
    if (!n) continue
    const style: NodeStyle = { ...n.style, ...patch }
    for (const k of Object.keys(style) as Array<keyof NodeStyle>) if (style[k] === undefined) delete style[k]
    out[id] = { ...n, style: Object.keys(style).length ? style : undefined }
  }
  return out
}

export function setIcon(nodes: NodeMap, id: string, icon: NodeIcon | null): NodeMap {
  const n = nodes[id]
  if (!n) return nodes
  const next = { ...n }
  if (icon) next.icon = icon
  else delete next.icon
  return { ...nodes, [id]: next }
}

export function setCollapsedDeep(nodes: NodeMap, id: string, collapsed: boolean, includeSelf: boolean): NodeMap {
  const out = { ...nodes }
  const ids = [...(includeSelf ? [id] : []), ...descendantsOf(nodes, id)]
  for (const k of ids) {
    const n = out[k]
    if (n && n.children.length) out[k] = { ...n, collapsed }
  }
  return out
}

/** Expand every ancestor so `id` becomes visible. */
export function revealNode(nodes: NodeMap, id: string): NodeMap {
  let out = nodes
  let cur = nodes[id]
  while (cur && cur.parentId) {
    const p = out[cur.parentId]!
    if (p.collapsed) out = { ...out, [p.id]: { ...p, collapsed: false } }
    cur = nodes[cur.parentId]
  }
  return out
}

/** Re-parent `id` under `newParentId` (appended, or at `index`). Refuses to move a node into itself. */
export function moveNode(nodes: NodeMap, id: string, newParentId: string, index?: number): NodeMap {
  const node = nodes[id]
  const target = nodes[newParentId]
  if (!node || !node.parentId || !target) return nodes
  if (id === newParentId || descendantsOf(nodes, id).includes(newParentId)) return nodes
  const oldParent = nodes[node.parentId]!
  const oldChildren = oldParent.children.filter((c) => c !== id)
  const base = oldParent.id === newParentId ? oldChildren : target.children
  const at = index === undefined ? base.length : Math.min(Math.max(0, index), base.length)
  const newChildren = [...base.slice(0, at), id, ...base.slice(at)]
  return {
    ...nodes,
    [oldParent.id]: { ...oldParent, children: oldChildren },
    [newParentId]: { ...target, collapsed: false, children: newChildren },
    [id]: { ...node, parentId: newParentId },
  }
}

export function indentNode(nodes: NodeMap, id: string): NodeMap | null {
  const node = nodes[id]
  if (!node?.parentId) return null
  const parent = nodes[node.parentId]!
  const at = parent.children.indexOf(id)
  if (at <= 0) return null
  return moveNode(nodes, id, parent.children[at - 1]!)
}

export function outdentNode(nodes: NodeMap, id: string): NodeMap | null {
  const node = nodes[id]
  if (!node?.parentId) return null
  const parent = nodes[node.parentId]!
  if (!parent.parentId) return null
  const grand = nodes[parent.parentId]!
  return moveNode(nodes, id, grand.id, grand.children.indexOf(parent.id) + 1)
}
