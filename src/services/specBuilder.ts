import type { MindMap, MindMapLayout, MindMapNode, NodeIcon, NodeStyle, ThemeId } from '@/types'
import { SCHEMA_VERSION } from '@/types'
import { uid } from '@/utils/id'

/** Compact tree notation used to author sample maps. */
export interface Spec {
  t: string
  c?: Spec[]
  collapsed?: boolean
  icon?: string
  color?: string
  style?: NodeStyle
  id?: string
  /** family tree: spouses of this person */
  spouses?: Spec[]
}

export const n = (t: string, c?: Spec[], extra: Partial<Spec> = {}): Spec => ({ t, c, ...extra })

export function buildMap(opts: {
  id?: string
  title: string
  folderId?: string | null
  favorite?: boolean
  trashed?: boolean
  layout?: MindMapLayout
  themeId?: ThemeId
  ageMinutes: number
  root: Spec
}): MindMap {
  const nodes: Record<string, MindMapNode> = {}
  const walk = (spec: Spec, parentId: string | null, order: number, spouse = false): string => {
    const id = spec.id ?? uid('n')
    const icon: NodeIcon | undefined = spec.icon ? { kind: 'emoji', value: spec.icon } : undefined
    const node: MindMapNode = { id, parentId, order, text: spec.t, children: [], layoutMode: 'auto' }
    if (spec.collapsed) node.collapsed = true
    if (spec.color) node.branchColor = spec.color
    if (spec.style) node.style = spec.style
    if (icon) node.icon = icon
    if (spouse) node.relation = 'spouse'
    nodes[id] = node
    const spouses = spec.spouses ?? []
    node.children = [...spouses.map((s, i) => walk(s, id, i, true)), ...(spec.c ?? []).map((child, i) => walk(child, id, spouses.length + i))]
    return id
  }
  const rootId = walk(opts.root, null, 0)
  const updatedAt = Date.now() - opts.ageMinutes * 60_000
  return {
    schemaVersion: SCHEMA_VERSION,
    id: opts.id ?? uid('m'),
    title: opts.title,
    folderId: opts.folderId ?? null,
    favorite: opts.favorite ?? false,
    trashedAt: opts.trashed ? updatedAt : null,
    createdAt: updatedAt - 3 * 86_400_000,
    updatedAt,
    themeId: opts.themeId ?? 'classic',
    layout: opts.layout ?? 'map',
    rootId,
    nodes,
    connections: [],
    boundaries: [],
  }
}
