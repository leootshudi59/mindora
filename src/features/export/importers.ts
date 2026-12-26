import type { MindMap, MindMapConnection, MindMapFolder, MindMapNode, MindMapRevision } from '@/types'
import { SCHEMA_VERSION } from '@/types'
import { parseFolder, parseMap, repairTree, sanitizeColor, sanitizeUrl, type ParseResult } from '@/features/editor/model/normalize'
import { usedAssets } from '@/features/editor/model/media'
import { parsePortableAssets, type PortableAssets } from '@/features/media/portable'
import { uid } from '@/utils/id'

/**
 * Importing files into the library. Every file is **validated first** — nothing touches existing data
 * until the caller confirms the preview this module returns.
 */

export const BACKUP_FORMAT = 'mindora-library'

export interface ImportedMap {
  map: MindMap
  warnings: string[]
  source: string
  /** images of the topics, by the ids used in this file */
  assets?: PortableAssets
}

export interface LibraryBackup {
  app: 'mindora'
  format: typeof BACKUP_FORMAT
  version: number
  exportedAt: string
  maps: MindMap[]
  folders: MindMapFolder[]
  revisions: MindMapRevision[]
  assets?: PortableAssets
}

export type ImportOutcome =
  | { kind: 'maps'; maps: ImportedMap[] }
  | { kind: 'backup'; backup: LibraryBackup; warnings: string[] }
  | { kind: 'error'; errors: string[] }

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/* ------------------------------------------------------------------ */
/* JSON                                                                */
/* ------------------------------------------------------------------ */

/** Images are optional: a topic whose image is not in the file is imported with an empty frame, and the user is told. */
function readAssets(raw: unknown, maps: MindMap[], warnings: string[]): PortableAssets {
  const assets = parsePortableAssets(raw)
  const used = new Set<string>()
  for (const m of maps) usedAssets(m.nodes, used)
  const missing = [...used].filter((id) => !assets[id]).length
  if (missing) warnings.push(missing === 1 ? 'An image is missing from this file or unreadable.' : `${missing} images are missing from this file or unreadable.`)
  return assets
}

/** A single exported map, a library backup, or a bare map object. */
export function parseJsonImport(text: string, source = 'file'): ImportOutcome {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return { kind: 'error', errors: ['This file is not valid JSON.'] }
  }
  if (!isObj(raw)) return { kind: 'error', errors: ['The file does not contain a mind map or a library backup.'] }

  if (raw.format === BACKUP_FORMAT || (Array.isArray(raw.maps) && raw.app === 'mindora')) return parseBackupObject(raw)

  const candidate = isObj(raw.map) ? raw.map : raw
  if (isObj(raw.map) && typeof raw.version === 'number' && raw.version > SCHEMA_VERSION) {
    return { kind: 'error', errors: [`This file was created by a newer version of Mindora (format ${raw.version}).`] }
  }
  const r = parseMap(candidate, { freshId: true })
  if (!r.ok) return { kind: 'error', errors: r.errors }
  const assets = readAssets(raw.assets, [r.value], r.warnings)
  return { kind: 'maps', maps: [{ map: r.value, warnings: r.warnings, source, assets }] }
}

export function parseBackupObject(raw: Record<string, unknown>): ImportOutcome {
  if (typeof raw.version === 'number' && raw.version > SCHEMA_VERSION) {
    return { kind: 'error', errors: [`This backup was created by a newer version of Mindora (format ${raw.version}).`] }
  }
  if (!Array.isArray(raw.maps)) return { kind: 'error', errors: ['The backup does not contain any maps.'] }
  const warnings: string[] = []
  const maps: MindMap[] = []
  raw.maps.forEach((m, i) => {
    const r: ParseResult<MindMap> = parseMap(m)
    if (r.ok) {
      maps.push(r.value)
      for (const w of r.warnings) warnings.push(`“${r.value.title}”: ${w}`)
    } else warnings.push(`Map ${i + 1} was skipped: ${r.errors.join(' ')}`)
  })
  const folders: MindMapFolder[] = []
  if (Array.isArray(raw.folders)) {
    for (const f of raw.folders) {
      const p = parseFolder(f)
      if (p) folders.push(p)
      else warnings.push('A folder entry was skipped.')
    }
  }
  const ids = new Set(maps.map((m) => m.id))
  const revisions: MindMapRevision[] = []
  if (Array.isArray(raw.revisions)) {
    for (const rv of raw.revisions) {
      if (!isObj(rv) || typeof rv.id !== 'string' || typeof rv.mapId !== 'string' || !ids.has(rv.mapId) || !isObj(rv.snapshot)) continue
      const snap = parseMap({ ...rv.snapshot, id: rv.mapId }, { freshId: false })
      if (!snap.ok) continue
      revisions.push({
        id: rv.id,
        mapId: rv.mapId,
        createdAt: typeof rv.createdAt === 'number' ? rv.createdAt : Date.now(),
        label: typeof rv.label === 'string' ? rv.label : 'Version',
        kind: rv.kind === 'manual' ? 'manual' : 'auto',
        nodeCount: Object.keys(snap.value.nodes).length,
        schemaVersion: SCHEMA_VERSION,
        snapshot: { title: snap.value.title, themeId: snap.value.themeId, layout: snap.value.layout, rootId: snap.value.rootId, nodes: snap.value.nodes, connections: snap.value.connections, boundaries: snap.value.boundaries },
      })
    }
  }
  if (!maps.length && !folders.length) return { kind: 'error', errors: ['The backup is empty or unreadable.', ...warnings] }
  const assets = readAssets(raw.assets, maps, warnings)
  return { kind: 'backup', backup: { app: 'mindora', format: BACKUP_FORMAT, version: SCHEMA_VERSION, exportedAt: typeof raw.exportedAt === 'string' ? raw.exportedAt : '', maps, folders, revisions, assets }, warnings }
}

/* ------------------------------------------------------------------ */
/* FreeMind (.mm)                                                      */
/* ------------------------------------------------------------------ */

const FREEMIND_ICONS: Record<string, string> = {
  idea: '💡',
  help: '❓',
  button_ok: '✅',
  button_cancel: '❌',
  yes: '✅',
  'stop-sign': '⛔',
  flag: '🚩',
  'flag-green': '🚩',
  bookmark: '🔖',
  clanbomber: '💣',
  password: '🔒',
  warning: '⚠️',
  messagebox_warning: '⚠️',
  'full-1': '1️⃣',
  'full-2': '2️⃣',
  'full-3': '3️⃣',
  'full-4': '4️⃣',
  'full-5': '5️⃣',
  star: '⭐',
  'ksmiletris': '😀',
  'gohome': '🏠',
  'launch': '🚀',
  'wizard': '🪄',
  'list': '📋',
  'mail': '✉️',
  'phone': '📞',
}

/** The text of a node: the TEXT attribute, or the visible text of its rich content. */
function freemindText(el: Element): string {
  const t = el.getAttribute('TEXT')
  if (t !== null) return t
  for (const child of Array.from(el.children)) {
    if (child.tagName === 'richcontent' && child.getAttribute('TYPE') === 'NODE') return (child.textContent ?? '').replace(/\s+/g, ' ').trim()
  }
  return ''
}

/** Parses a FreeMind file into a map (iteratively, so deep files cannot overflow the stack). */
export function parseFreemind(xml: string, source = 'FreeMind file'): ImportOutcome {
  if (typeof DOMParser === 'undefined') return { kind: 'error', errors: ['FreeMind import needs a browser environment.'] }
  const doc = new DOMParser().parseFromString(xml, 'application/xml')
  if (doc.getElementsByTagName('parsererror').length) return { kind: 'error', errors: ['This file is not valid XML.'] }
  const mapEl = doc.documentElement
  if (!mapEl || mapEl.tagName !== 'map') return { kind: 'error', errors: ['This is not a FreeMind (.mm) file: the <map> element is missing.'] }
  const rootEl = Array.from(mapEl.children).find((c) => c.tagName === 'node')
  if (!rootEl) return { kind: 'error', errors: ['The FreeMind file contains no topics.'] }

  const warnings: string[] = []
  const nodes: Record<string, MindMapNode> = {}
  const idByXmlId = new Map<string, string>()
  const arrows: Array<{ from: string; destination: string; color?: string; label?: string }> = []

  const stack: Array<{ el: Element; parentId: string | null; order: number }> = [{ el: rootEl, parentId: null, order: 0 }]
  // process in document order: pop from the end but push children reversed
  while (stack.length) {
    const { el, parentId, order } = stack.pop()!
    const id = uid('n')
    const xmlId = el.getAttribute('ID')
    if (xmlId) idByXmlId.set(xmlId, id)
    const node: MindMapNode = { id, parentId, order, text: freemindText(el), children: [], layoutMode: 'auto' }
    if (el.getAttribute('FOLDED') === 'true') node.collapsed = true
    const pos = el.getAttribute('POSITION')
    if (parentId && (pos === 'left' || pos === 'right')) node.side = pos
    const color = sanitizeColor(el.getAttribute('COLOR'))
    const bg = sanitizeColor(el.getAttribute('BACKGROUND_COLOR'))
    if (color || bg) node.style = { ...(color ? { color } : {}), ...(bg ? { fill: bg } : {}) }
    const link = sanitizeUrl(el.getAttribute('LINK'))
    if (link) node.link = link
    else if (el.getAttribute('LINK')) warnings.push('A link with an unsupported address was dropped.')
    const kids: Array<{ el: Element; parentId: string | null; order: number }> = []
    for (const child of Array.from(el.children)) {
      if (child.tagName === 'node') kids.push({ el: child, parentId: id, order: kids.length })
      else if (child.tagName === 'font') {
        const size = Number(child.getAttribute('SIZE'))
        node.style = {
          ...node.style,
          ...(child.getAttribute('BOLD') === 'true' ? { bold: true } : {}),
          ...(child.getAttribute('ITALIC') === 'true' ? { italic: true } : {}),
          ...(Number.isFinite(size) && size >= 6 && size <= 200 && size !== 12 ? { fontSize: Math.round(size) } : {}),
        }
      } else if (child.tagName === 'richcontent' && child.getAttribute('TYPE') === 'NOTE') {
        const paras = Array.from(child.getElementsByTagName('p')).map((p) => (p.textContent ?? '').replace(/\s+/g, ' ').trim())
        const note = (paras.length ? paras.join('\n') : (child.textContent ?? '')).trim()
        if (note) node.notes = note
      } else if (child.tagName === 'icon') {
        const icon = FREEMIND_ICONS[child.getAttribute('BUILTIN') ?? '']
        if (icon && !node.icon) node.icon = { kind: 'emoji', value: icon }
      } else if (child.tagName === 'edge') {
        const c = sanitizeColor(child.getAttribute('COLOR'))
        if (c && parentId && !node.style?.line) node.style = { ...node.style, line: { color: c } }
      } else if (child.tagName === 'arrowlink') {
        const dest = child.getAttribute('DESTINATION')
        if (dest) arrows.push({ from: id, destination: dest, color: sanitizeColor(child.getAttribute('COLOR')), label: child.getAttribute('MIDDLE_LABEL') ?? undefined })
      }
    }
    nodes[id] = node
    if (parentId) nodes[parentId]!.children.push(id)
    // reversed so that popping yields document order
    for (let i = kids.length - 1; i >= 0; i--) stack.push(kids[i]!)
  }

  // the order of children follows document order because ids were created in that order per parent
  const rootId = Object.values(nodes).find((n) => n.parentId === null)!.id
  const repaired = repairTree(nodes, rootId, warnings)
  const connections: MindMapConnection[] = []
  for (const a of arrows) {
    const to = idByXmlId.get(a.destination)
    if (to && repaired.nodes[a.from] && repaired.nodes[to] && a.from !== to) {
      connections.push({ id: uid('c'), fromId: a.from, toId: to, ...(a.label ? { label: a.label } : {}), ...(a.color ? { style: { color: a.color } } : {}) })
    }
  }
  const root = repaired.nodes[repaired.rootId]!
  const now = Date.now()
  const hasSides = root.children.some((c) => repaired.nodes[c]!.side)
  const map: MindMap = {
    schemaVersion: SCHEMA_VERSION,
    id: uid('m'),
    title: root.text.replace(/\s+/g, ' ').trim().slice(0, 120) || 'Imported mind map',
    folderId: null,
    favorite: false,
    trashedAt: null,
    createdAt: now,
    updatedAt: now,
    themeId: 'classic',
    layout: hasSides ? 'map' : 'right',
    rootId: repaired.rootId,
    nodes: repaired.nodes,
    connections,
    boundaries: [],
  }
  return { kind: 'maps', maps: [{ map, warnings: [...new Set(warnings)], source }] }
}

/** Looks at the content (not only the extension) to pick the right parser. */
export function parseImportText(text: string, filename: string): ImportOutcome {
  const trimmed = text.trimStart()
  if (/\.mm$/i.test(filename) || trimmed.startsWith('<')) return parseFreemind(text, filename)
  return parseJsonImport(text, filename)
}
