import type {
  Marriage,
  BranchLayout,
  ConnectionStyle,
  DashStyle,
  MindMap,
  MindMapBoundary,
  MindMapConnection,
  MindMapFolder,
  MindMapNode,
  NodeStyle,
  PersonDetails,
  Point,
  ThemeId,
  Viewport,
  MindMapLayout,
} from '@/types'
import { SCHEMA_VERSION } from '@/types'
import { uid } from '@/utils/id'
import { attachedParentOf, bloodParentOf, otherParentOf, repairFamily } from './family'

/**
 * Validation, repair and migration of persisted / imported data.
 *
 * `parseMap` is the single entry point: it accepts anything (an old step-1 record, a JSON import,
 * a FreeMind conversion…) and either returns a valid, current-version `MindMap` — with every
 * structural problem repaired and reported as a warning — or a list of fatal errors.
 */

export interface ParseOk<T> {
  ok: true
  value: T
  /** Non-fatal problems that were repaired. */
  warnings: string[]
}
export interface ParseFail {
  ok: false
  errors: string[]
}
export type ParseResult<T> = ParseOk<T> | ParseFail

const LAYOUTS: readonly MindMapLayout[] = ['map', 'right', 'left', 'org', 'list', 'manual', 'family']
const BRANCH_LAYOUTS: readonly BranchLayout[] = ['right', 'left', 'org', 'list']
const THEMES: readonly ThemeId[] = ['classic', 'vivid', 'ocean', 'forest', 'sunset', 'mono', 'night']
const SHAPES = ['rounded', 'pill', 'rectangle', 'line', 'none'] as const
const LINE_SHAPES = ['curve', 'straight', 'elbow'] as const
const DASHES: readonly DashStyle[] = ['solid', 'dashed', 'dotted']
const ARROWS = ['none', 'end', 'both'] as const

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const str = (v: unknown, fallback = ''): string => (typeof v === 'string' ? v : fallback)
const oneOf = <T extends string>(v: unknown, list: readonly T[]): T | undefined => (typeof v === 'string' && (list as readonly string[]).includes(v) ? (v as T) : undefined)
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

const HEX = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i
/** Only plain hex colours are accepted — they end up in SVG/CSS, so nothing else is let through. */
export const sanitizeColor = (v: unknown): string | undefined => (typeof v === 'string' && HEX.test(v.trim()) ? v.trim() : undefined)

/** Accepts http(s) and mailto links only; adds `https://` to bare domains. Returns undefined for anything else. */
export function sanitizeUrl(v: unknown): string | undefined {
  if (typeof v !== 'string') return undefined
  const raw = v.trim()
  if (!raw) return undefined
  const candidate = /^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw) ? `mailto:${raw}` : `https://${raw}`
  try {
    const u = new URL(candidate)
    if (u.protocol === 'http:' || u.protocol === 'https:') return u.hostname.includes('.') || u.hostname === 'localhost' ? u.toString() : undefined
    if (u.protocol === 'mailto:') return candidate
  } catch {
    /* not a URL */
  }
  return undefined
}

function sanitizePoint(v: unknown): Point | undefined {
  return isObj(v) && isNum(v.x) && isNum(v.y) ? { x: v.x, y: v.y } : undefined
}

function sanitizeLine(v: unknown): NodeStyle['line'] {
  if (!isObj(v)) return undefined
  const out: NonNullable<NodeStyle['line']> = {}
  const color = sanitizeColor(v.color)
  if (color) out.color = color
  if (isNum(v.width)) out.width = clamp(v.width, 0.5, 24)
  const shape = oneOf(v.shape, LINE_SHAPES)
  if (shape) out.shape = shape
  const dash = oneOf(v.dash, DASHES)
  if (dash) out.dash = dash
  return Object.keys(out).length ? out : undefined
}

function sanitizeStyle(v: unknown): NodeStyle | undefined {
  if (!isObj(v)) return undefined
  const s: NodeStyle = {}
  const shape = oneOf(v.shape, SHAPES)
  if (shape) s.shape = shape
  for (const k of ['fill', 'color', 'border'] as const) {
    const c = sanitizeColor(v[k])
    if (c) s[k] = c
  }
  if (isNum(v.borderWidth)) s.borderWidth = clamp(v.borderWidth, 0, 12)
  if (isNum(v.fontSize)) s.fontSize = clamp(Math.round(v.fontSize), 6, 200)
  if (typeof v.bold === 'boolean') s.bold = v.bold
  if (typeof v.italic === 'boolean') s.italic = v.italic
  const line = sanitizeLine(v.line)
  if (line) s.line = line
  return Object.keys(s).length ? s : undefined
}

function sanitizePerson(v: unknown): PersonDetails | undefined {
  if (!isObj(v)) return undefined
  const p: PersonDetails = {}
  if (v.sex === 'male' || v.sex === 'female') p.sex = v.sex
  for (const k of ['birthYear', 'deathYear'] as const) {
    const y = v[k]
    if (isNum(y) && Number.isInteger(y) && y >= 1 && y <= 9999) p[k] = y
  }
  for (const k of ['maidenName', 'birthPlace', 'deathPlace'] as const) {
    const t = v[k]
    if (typeof t === 'string' && t.trim()) p[k] = t
  }
  if (v.isMe === true) p.isMe = true
  return Object.keys(p).length ? p : undefined
}

function sanitizeMarriage(v: unknown): Marriage | undefined {
  if (!isObj(v)) return undefined
  const m: Marriage = {}
  for (const k of ['date', 'place'] as const) {
    const t = v[k]
    if (typeof t === 'string' && t.trim()) m[k] = t
  }
  return m
}

/* ------------------------------------------------------------------ */
/* Migrations                                                          */
/* ------------------------------------------------------------------ */

type Raw = Record<string, unknown>

/**
 * One step per schema version. A step receives data of version N and returns data of version N+1.
 * They only *add* what the new version requires; `repair` (below) is what guarantees consistency.
 */
const migrations: Record<number, (raw: Raw) => Raw> = {
  // v1 (step 1) → v2: connections, boundaries, per-node order / layout mode, schema marker.
  1: (raw) => {
    const nodes = isObj(raw.nodes) ? raw.nodes : {}
    const next: Record<string, unknown> = {}
    for (const [id, n] of Object.entries(nodes)) {
      if (!isObj(n)) continue
      next[id] = { layoutMode: 'auto', ...n }
    }
    return { ...raw, nodes: next, connections: raw.connections ?? [], boundaries: raw.boundaries ?? [], schemaVersion: 2 }
  },
}

/** Brings raw data up to `SCHEMA_VERSION`. Throws when the data comes from a newer version of the app. */
export function migrateRaw(raw: Raw): Raw {
  let version = isNum(raw.schemaVersion) ? Math.floor(raw.schemaVersion) : 1
  if (version < 1) version = 1
  if (version > SCHEMA_VERSION) throw new Error(`This file was created by a newer version of Mindora (data format ${version}; this version understands up to ${SCHEMA_VERSION}).`)
  let cur: Raw = raw
  while (version < SCHEMA_VERSION) {
    const step = migrations[version]
    if (!step) throw new Error(`No migration from data format ${version}.`)
    cur = step(cur)
    version++
  }
  return cur
}

/* ------------------------------------------------------------------ */
/* Repair                                                              */
/* ------------------------------------------------------------------ */

function sanitizeNode(id: string, v: Raw): MindMapNode {
  const n: MindMapNode = {
    id,
    parentId: typeof v.parentId === 'string' ? v.parentId : null,
    order: isNum(v.order) ? v.order : 0,
    text: typeof v.text === 'string' ? v.text : v.text === null || v.text === undefined ? '' : String(v.text),
    children: Array.isArray(v.children) ? v.children.filter((c): c is string => typeof c === 'string') : [],
    layoutMode: v.layoutMode === 'manual' ? 'manual' : 'auto',
  }
  if (v.collapsed === true) n.collapsed = true
  const side = oneOf(v.side, ['left', 'right'] as const)
  if (side) n.side = side
  const position = sanitizePoint(v.position)
  if (position) n.position = position
  const layout = oneOf(v.layout, BRANCH_LAYOUTS)
  if (layout) n.layout = layout
  const bc = sanitizeColor(v.branchColor)
  if (bc) n.branchColor = bc
  const style = sanitizeStyle(v.style)
  if (style) n.style = style
  if (isObj(v.icon) && (v.icon.kind === 'emoji' || v.icon.kind === 'lucide') && typeof v.icon.value === 'string' && v.icon.value) n.icon = { kind: v.icon.kind, value: v.icon.value }
  if (typeof v.notes === 'string' && v.notes.trim()) n.notes = v.notes
  const link = sanitizeUrl(v.link)
  if (link) n.link = link
  const person = sanitizePerson(v.person)
  if (person) n.person = person
  if (v.relation === 'spouse' || v.relation === 'parent') n.relation = v.relation
  if (typeof v.coParentId === 'string' || v.coParentId === null) n.coParentId = v.coParentId
  const marriage = sanitizeMarriage(v.marriage)
  if (marriage && n.relation === 'spouse') n.marriage = marriage
  if (isObj(v.ended) && n.relation === 'spouse') n.ended = typeof v.ended.date === 'string' && v.ended.date.trim() ? { date: v.ended.date } : {}
  if (Array.isArray(v.media) && v.media.length) n.media = v.media.filter(isObj).map((m) => ({ ...(m as object) })) as MindMapNode['media']
  if (isObj(v.ext)) n.ext = v.ext
  return n
}

/**
 * Guarantees the tree invariants:
 * `children` ↔ `parentId` agree, every node has exactly one parent (or is the root / a floating topic),
 * there is no cycle, `order` mirrors the position among siblings. Returns the repaired nodes.
 */
export function repairTree(input: Record<string, MindMapNode>, preferredRoot: string | undefined, warnings: string[]): { nodes: Record<string, MindMapNode>; rootId: string } {
  const nodes: Record<string, MindMapNode> = {}
  for (const [id, n] of Object.entries(input)) nodes[id] = { ...n, children: [...n.children] }

  // --- central topic -------------------------------------------------------
  let rootId = preferredRoot && nodes[preferredRoot] ? preferredRoot : undefined
  if (!rootId) {
    const candidates = Object.values(nodes).filter((n) => n.parentId === null)
    const size = (id: string): number => {
      let c = 0
      const stack = [id]
      const seen = new Set<string>()
      while (stack.length) {
        const cur = stack.pop()!
        if (seen.has(cur)) continue
        seen.add(cur)
        c++
        for (const k of nodes[cur]?.children ?? []) stack.push(k)
      }
      return c
    }
    candidates.sort((a, b) => size(b.id) - size(a.id))
    rootId = candidates[0]?.id
    if (rootId) warnings.push('The central topic was missing and has been recovered.')
  }
  if (!rootId) {
    const root: MindMapNode = { id: uid('n'), parentId: null, order: 0, text: 'Central topic', children: [], layoutMode: 'auto' }
    nodes[root.id] = root
    rootId = root.id
    warnings.push('The map had no topics; a central topic was created.')
  }
  nodes[rootId]!.parentId = null

  // --- children lists: one claim per node ----------------------------------
  const claimed = new Set<string>([rootId])
  for (const id of Object.keys(nodes)) {
    const n = nodes[id]!
    const kids: string[] = []
    for (const c of n.children) {
      if (!nodes[c] || c === id || claimed.has(c)) {
        if (c !== id) warnings.push('A duplicated or dangling child reference was removed.')
        continue
      }
      claimed.add(c)
      kids.push(c)
      nodes[c]!.parentId = id
    }
    n.children = kids
  }
  // nodes that name a parent which does not list them
  for (const n of Object.values(nodes)) {
    if (claimed.has(n.id)) continue
    const p = n.parentId ? nodes[n.parentId] : undefined
    if (p && p.id !== n.id) {
      p.children.push(n.id)
      claimed.add(n.id)
    } else {
      n.parentId = null // floating
      claimed.add(n.id)
    }
  }

  // --- cycles: whatever cannot be reached from a top-level topic is detached --
  const tops = Object.values(nodes).filter((n) => n.parentId === null)
  const visited = new Set<string>()
  const visit = (start: string) => {
    const stack = [start]
    while (stack.length) {
      const cur = stack.pop()!
      if (visited.has(cur)) continue
      visited.add(cur)
      for (const c of nodes[cur]!.children) stack.push(c)
    }
  }
  for (const t of tops) visit(t.id)
  for (const id of Object.keys(nodes)) {
    if (visited.has(id)) continue
    // `id` is in (or below) a cycle: cut it from its parent and let it float
    const n = nodes[id]!
    const parent = n.parentId ? nodes[n.parentId] : undefined
    if (parent) parent.children = parent.children.filter((c) => c !== id)
    n.parentId = null
    warnings.push('A circular reference was found; the topic was detached as a floating topic.')
    visit(id)
  }

  repairFamily(nodes)

  // --- order ----------------------------------------------------------------
  for (const n of Object.values(nodes)) n.children.forEach((c, i) => (nodes[c]!.order = i))
  nodes[rootId]!.order = 0
  const floating = Object.values(nodes)
    .filter((n) => n.parentId === null && n.id !== rootId)
    .sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : 1))
  floating.forEach((n, i) => {
    n.order = i + 1
    if (!n.position) n.position = { x: 0, y: 0 }
    n.layoutMode = 'manual'
  })
  return { nodes, rootId }
}

function sanitizeConnections(v: unknown, nodes: Record<string, MindMapNode>, warnings: string[]): MindMapConnection[] {
  if (!Array.isArray(v)) return []
  const out: MindMapConnection[] = []
  const ids = new Set<string>()
  for (const c of v) {
    if (!isObj(c) || typeof c.fromId !== 'string' || typeof c.toId !== 'string' || !nodes[c.fromId] || !nodes[c.toId] || c.fromId === c.toId) {
      warnings.push('An invalid connection was removed.')
      continue
    }
    let id = typeof c.id === 'string' && c.id ? c.id : uid('c')
    if (ids.has(id)) id = uid('c')
    ids.add(id)
    const conn: MindMapConnection = { id, fromId: c.fromId, toId: c.toId }
    if (typeof c.label === 'string' && c.label) conn.label = c.label
    if (isObj(c.style)) {
      const s: ConnectionStyle = {}
      const color = sanitizeColor(c.style.color)
      if (color) s.color = color
      if (isNum(c.style.width)) s.width = clamp(c.style.width, 0.5, 24)
      const dash = oneOf(c.style.dash, DASHES)
      if (dash) s.dash = dash
      const arrow = oneOf(c.style.arrow, ARROWS)
      if (arrow) s.arrow = arrow
      if (Object.keys(s).length) conn.style = s
    }
    const bend = sanitizePoint(c.bend)
    if (bend) conn.bend = bend
    out.push(conn)
  }
  return out
}

function sanitizeBoundaries(v: unknown, nodes: Record<string, MindMapNode>): MindMapBoundary[] {
  if (!Array.isArray(v)) return []
  const out: MindMapBoundary[] = []
  const ids = new Set<string>()
  for (const b of v) {
    if (!isObj(b) || !Array.isArray(b.nodeIds)) continue
    const nodeIds = b.nodeIds.filter((n): n is string => typeof n === 'string' && !!nodes[n])
    if (!nodeIds.length) continue
    let id = typeof b.id === 'string' && b.id ? b.id : uid('b')
    if (ids.has(id)) id = uid('b')
    ids.add(id)
    const bound: MindMapBoundary = { id, nodeIds: [...new Set(nodeIds)] }
    if (typeof b.label === 'string' && b.label) bound.label = b.label
    const color = sanitizeColor(b.color)
    if (color) bound.color = color
    out.push(bound)
  }
  return out
}

function sanitizeViewport(v: unknown): Viewport | undefined {
  if (!isObj(v) || !isNum(v.x) || !isNum(v.y) || !isNum(v.zoom)) return undefined
  return { x: v.x, y: v.y, zoom: clamp(v.zoom, 0.05, 10) }
}

/**
 * Validates, migrates and repairs one map.
 * `fresh` — give the map a new id (used by imports so nothing in the library is overwritten).
 */
export function parseMap(input: unknown, opts: { freshId?: boolean } = {}): ParseResult<MindMap> {
  if (!isObj(input)) return { ok: false, errors: ['The data is not a mind map object.'] }
  if (!isObj(input.nodes) || Object.keys(input.nodes).length === 0) return { ok: false, errors: ['The mind map contains no topics.'] }
  let raw: Raw
  try {
    raw = migrateRaw(input)
  } catch (e) {
    return { ok: false, errors: [e instanceof Error ? e.message : 'Unsupported data format.'] }
  }
  const warnings: string[] = []
  const sanitized: Record<string, MindMapNode> = {}
  for (const [id, n] of Object.entries(raw.nodes as Raw)) {
    if (isObj(n)) sanitized[id] = sanitizeNode(id, n)
    else warnings.push('A malformed topic was ignored.')
  }
  if (!Object.keys(sanitized).length) return { ok: false, errors: ['The mind map contains no valid topics.'] }
  const { nodes, rootId } = repairTree(sanitized, typeof raw.rootId === 'string' ? raw.rootId : undefined, warnings)

  const now = Date.now()
  const created = isNum(raw.createdAt) ? raw.createdAt : now
  const map: MindMap = {
    schemaVersion: SCHEMA_VERSION,
    id: opts.freshId || typeof raw.id !== 'string' || !raw.id ? uid('m') : raw.id,
    title: str(raw.title, 'Untitled mind map').trim() || 'Untitled mind map',
    folderId: typeof raw.folderId === 'string' ? raw.folderId : null,
    favorite: raw.favorite === true,
    trashedAt: isNum(raw.trashedAt) ? raw.trashedAt : null,
    createdAt: created,
    updatedAt: isNum(raw.updatedAt) ? raw.updatedAt : created,
    themeId: oneOf(raw.themeId, THEMES) ?? 'classic',
    layout: oneOf(raw.layout, LAYOUTS) ?? 'map',
    rootId,
    nodes,
    connections: sanitizeConnections(raw.connections, nodes, warnings),
    boundaries: sanitizeBoundaries(raw.boundaries, nodes),
  }
  const viewport = sanitizeViewport(raw.viewport)
  if (viewport) map.viewport = viewport
  if (isObj(raw.assets)) map.assets = raw.assets as MindMap['assets']
  if (isObj(raw.ext)) map.ext = raw.ext
  return { ok: true, value: map, warnings: [...new Set(warnings)] }
}

/** Reads a stored record: cheap when it is already current, full migration otherwise. */
export function readStoredMap(raw: unknown): MindMap | null {
  if (isObj(raw) && raw.schemaVersion === SCHEMA_VERSION) return raw as unknown as MindMap
  const r = parseMap(raw)
  return r.ok ? r.value : null
}

export function parseFolder(input: unknown): MindMapFolder | null {
  if (!isObj(input) || typeof input.id !== 'string' || !input.id) return null
  return {
    id: input.id,
    name: str(input.name, 'Folder').trim() || 'Folder',
    parentId: typeof input.parentId === 'string' ? input.parentId : null,
    createdAt: isNum(input.createdAt) ? input.createdAt : Date.now(),
    trashedAt: isNum(input.trashedAt) ? input.trashedAt : null,
  }
}

/** Checks the structural invariants of a map. Returns human-readable problems (empty when sound). */
export function checkInvariants(map: Pick<MindMap, 'rootId' | 'nodes' | 'connections' | 'boundaries'>): string[] {
  const problems: string[] = []
  const { nodes, rootId } = map
  const root = nodes[rootId]
  if (!root) return ['missing root']
  if (root.parentId !== null) problems.push('root has a parent')
  const seen = new Set<string>()
  const walk = (id: string, parent: string | null) => {
    if (seen.has(id)) {
      problems.push(`cycle or duplicate at ${id}`)
      return
    }
    seen.add(id)
    const n = nodes[id]
    if (!n) {
      problems.push(`dangling child ${id}`)
      return
    }
    if (n.parentId !== parent) problems.push(`parent mismatch at ${id}`)
    if (n.relation === 'spouse' && parent === null) problems.push(`misplaced spouse ${id}`)
    if (!n.relation && parent !== null && nodes[parent]?.relation === 'spouse' && n.coParentId !== null && !otherParentOf(nodes, id)) problems.push(`${id} hangs from a spouse without saying from which union`)
    if ((n.marriage || n.ended) && n.relation !== 'spouse') problems.push(`marriage or divorce without a spouse at ${id}`)
    if (n.relation === 'parent' && (parent === null || !nodes[parent]?.relation || attachedParentOf(nodes, parent) !== id)) problems.push(`misplaced parent ${id}`)
    if (n.coParentId && (nodes[n.coParentId]?.relation !== 'spouse' || nodes[n.coParentId]?.parentId !== bloodParentOf(nodes, id))) problems.push(`other parent of ${id} is not a spouse of its parent`)
    n.children.forEach((c, i) => {
      if (nodes[c] && nodes[c]!.order !== i) problems.push(`order mismatch at ${c}`)
      walk(c, id)
    })
  }
  walk(rootId, null)
  for (const n of Object.values(nodes)) if (n.parentId === null && n.id !== rootId) walk(n.id, null)
  if (Object.values(nodes).filter((n) => n.person?.isMe).length > 1) problems.push('several people are marked as me')
  for (const id of Object.keys(nodes)) if (!seen.has(id)) problems.push(`unreachable topic ${id}`)
  for (const c of map.connections) if (!nodes[c.fromId] || !nodes[c.toId]) problems.push(`connection ${c.id} points to a missing topic`)
  for (const b of map.boundaries) for (const id of b.nodeIds) if (!nodes[id]) problems.push(`boundary ${b.id} points to a missing topic`)
  return problems
}
