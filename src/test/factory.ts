import type { MindMap, MindMapLayout, MindMapNode } from '@/types'
import { SCHEMA_VERSION } from '@/types'

/** Compact tree notation for tests: `t('Root', [t('A', [t('A1')]), t('B')])` — ids equal the texts. */
export interface T {
  t: string
  c?: T[]
  collapsed?: boolean
}
export const t = (text: string, c?: T[], extra: Partial<T> = {}): T => ({ t: text, c, ...extra })

export function makeMap(root: T, opts: { layout?: MindMapLayout; id?: string } = {}): MindMap {
  const nodes: Record<string, MindMapNode> = {}
  const walk = (s: T, parentId: string | null, order: number): string => {
    const node: MindMapNode = { id: s.t, parentId, order, text: s.t, children: [], layoutMode: 'auto' }
    if (s.collapsed) node.collapsed = true
    nodes[s.t] = node
    node.children = (s.c ?? []).map((k, i) => walk(k, s.t, i))
    return s.t
  }
  const rootId = walk(root, null, 0)
  return {
    schemaVersion: SCHEMA_VERSION,
    id: opts.id ?? 'm_test',
    title: 'Test',
    folderId: null,
    favorite: false,
    trashedAt: null,
    createdAt: 1,
    updatedAt: 1,
    themeId: 'classic',
    layout: opts.layout ?? 'map',
    rootId,
    nodes,
    connections: [],
    boundaries: [],
  }
}

/** A balanced pseudo-random tree with `count` topics (deterministic). */
export function bigMap(count: number, opts: { layout?: MindMapLayout; branching?: number } = {}): MindMap {
  const branching = opts.branching ?? 4
  const nodes: Record<string, MindMapNode> = {}
  const mk = (i: number, parentId: string | null, order: number): MindMapNode => ({
    id: `n${i}`,
    parentId,
    order,
    text: i === 0 ? 'Root' : `Topic ${i} ${'lorem '.repeat(i % 5)}`.trim(),
    children: [],
    layoutMode: 'auto',
  })
  nodes.n0 = mk(0, null, 0)
  for (let i = 1; i < count; i++) {
    const parent = Math.floor((i - 1) / branching)
    const p = nodes[`n${parent}`]!
    nodes[`n${i}`] = mk(i, p.id, p.children.length)
    p.children.push(`n${i}`)
  }
  return {
    schemaVersion: SCHEMA_VERSION,
    id: 'm_big',
    title: 'Big',
    folderId: null,
    favorite: false,
    trashedAt: null,
    createdAt: 1,
    updatedAt: 1,
    themeId: 'classic',
    layout: opts.layout ?? 'map',
    rootId: 'n0',
    nodes,
    connections: [],
    boundaries: [],
  }
}
