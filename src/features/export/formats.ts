import type { MindMap, MindMapNode } from '@/types'
import { SCHEMA_VERSION } from '@/types'
import { personLabel } from '@/features/editor/model/family'
import type { PortableAssets } from '@/features/media/portable'
import { floatingIds } from '@/utils/tree'

/**
 * Text-based export formats. Pure functions of a map — no DOM, no browser APIs — so they run in tests too.
 * Everything is exported in full (collapsed branches included): collapsing is a view setting, not content.
 */

export const JSON_FORMAT = 'mindora-map'

/** `assets`: the images of the topics, so that the file is complete on its own. */
export function toJson(map: MindMap, assets: PortableAssets = {}): string {
  return JSON.stringify({ app: 'mindora', format: JSON_FORMAT, version: SCHEMA_VERSION, exportedAt: new Date().toISOString(), map, ...(Object.keys(assets).length ? { assets } : {}) }, null, 2)
}

/** Depth-first walk over the central tree, then over each floating topic. Callbacks get depth relative to their own tree. */
function walkAll(map: MindMap, visit: (node: MindMapNode, depth: number, floating: boolean) => void): void {
  const walk = (id: string, depth: number, floating: boolean) => {
    const n = map.nodes[id]
    if (!n) return
    visit(n, depth, floating)
    for (const c of n.children) walk(c, depth + 1, floating)
  }
  walk(map.rootId, 0, false)
  for (const f of floatingIds(map.nodes, map.rootId)) walk(f, 0, true)
}

const oneLine = (s: string) => s.replace(/\s*\n+\s*/g, ' ').trim()

/* ------------------------------------------------------------------ */
/* Plain text & Markdown list                                          */
/* ------------------------------------------------------------------ */

export function toText(map: MindMap): string {
  const lines: string[] = []
  walkAll(map, (n, d) => lines.push(`${'  '.repeat(d)}${d ? '- ' : ''}${oneLine(personLabel(n, map.nodes))}`))
  return lines.join('\n') + '\n'
}

const mdEscape = (s: string) => s.replace(/([\\`*_[\]<>])/g, '\\$1')

/** Markdown: the central topic is the title, everything else a nested bullet list (notes as quotes, links as links). */
export function toMarkdown(map: MindMap): string {
  const out: string[] = []
  const label = (n: MindMapNode) => {
    const t = mdEscape(oneLine(personLabel(n, map.nodes))) || '(empty)'
    const withIcon = n.icon?.kind === 'emoji' ? `${n.icon.value} ${t}` : t
    return n.link ? `[${withIcon}](${n.link})` : withIcon
  }
  const notes = (n: MindMapNode, indent: string) => {
    if (n.notes) for (const l of n.notes.split(/\r?\n/)) out.push(`${indent}> ${l}`)
  }
  const root = map.nodes[map.rootId]!
  out.push(`# ${label(root)}`, '')
  notes(root, '')
  if (root.notes) out.push('')
  const walk = (id: string, depth: number) => {
    const n = map.nodes[id]!
    out.push(`${'  '.repeat(depth)}- ${label(n)}`)
    notes(n, '  '.repeat(depth + 1))
    for (const c of n.children) walk(c, depth + 1)
  }
  for (const c of root.children) walk(c, 0)
  const floating = floatingIds(map.nodes, map.rootId)
  if (floating.length) {
    out.push('', '## Floating topics', '')
    for (const f of floating) walk(f, 0)
  }
  if (map.connections.length) {
    out.push('', '## Connections', '')
    for (const c of map.connections) {
      const a = map.nodes[c.fromId]
      const b = map.nodes[c.toId]
      if (a && b) out.push(`- ${mdEscape(oneLine(personLabel(a)))} → ${mdEscape(oneLine(personLabel(b)))}${c.label ? ` (${mdEscape(c.label)})` : ''}`)
    }
  }
  return out.join('\n') + '\n'
}

/* ------------------------------------------------------------------ */
/* Markdown + Mermaid mind map                                         */
/* ------------------------------------------------------------------ */

const mermaidText = (s: string) => oneLine(s).replace(/"/g, '&quot;') || ' '

/**
 * Markdown document with a Mermaid `mindmap` diagram (renders on GitHub, GitLab, Obsidian, Notion…).
 * Mermaid mind maps have a single root and no cross-links, so floating topics are grouped under a
 * "Floating topics" branch and connections are listed below the diagram.
 */
export function toMermaid(map: MindMap): string {
  const lines: string[] = ['mindmap']
  let i = 0
  const id = () => `n${++i}`
  const root = map.nodes[map.rootId]!
  lines.push(`  ${id()}(("${mermaidText(personLabel(root))}"))`)
  const walk = (nid: string, depth: number) => {
    const n = map.nodes[nid]!
    lines.push(`${'  '.repeat(depth + 1)}${id()}["${mermaidText(personLabel(n, map.nodes))}"]`)
    for (const c of n.children) walk(c, depth + 1)
  }
  for (const c of root.children) walk(c, 1)
  const floating = floatingIds(map.nodes, map.rootId)
  if (floating.length) {
    lines.push(`    ${id()}["Floating topics"]`)
    for (const f of floating) walk(f, 2)
  }
  const out = ['# ' + mdEscape(oneLine(personLabel(root))), '', '```mermaid', ...lines, '```', '']
  if (map.connections.length) {
    out.push('## Connections', '')
    for (const c of map.connections) {
      const a = map.nodes[c.fromId]
      const b = map.nodes[c.toId]
      if (a && b) out.push(`- ${mdEscape(oneLine(personLabel(a)))} → ${mdEscape(oneLine(personLabel(b)))}${c.label ? ` (${mdEscape(c.label)})` : ''}`)
    }
    out.push('')
  }
  return out.join('\n')
}

/* ------------------------------------------------------------------ */
/* FreeMind (.mm)                                                      */
/* ------------------------------------------------------------------ */

const xmlAttr = (s: string) =>
  s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/\r?\n/g, '&#xa;')
const xmlText = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/**
 * FreeMind 1.0.1 file. Text, folding, side, colours, font, links, notes and cross-links (`arrowlink`) are kept.
 * FreeMind has no emoji icons (they are prefixed to the text) and no floating topics (they become first-level topics).
 */
export function toFreemind(map: MindMap): string {
  const outConnections = new Map<string, string[]>()
  for (const c of map.connections) {
    if (!map.nodes[c.fromId] || !map.nodes[c.toId]) continue
    const attrs = `DESTINATION="ID_${xmlAttr(c.toId)}" STARTARROW="None" ENDARROW="Default"${c.style?.color ? ` COLOR="${xmlAttr(c.style.color)}"` : ''}${c.label ? ` MIDDLE_LABEL="${xmlAttr(c.label)}"` : ''}`
    outConnections.set(c.fromId, [...(outConnections.get(c.fromId) ?? []), attrs])
  }
  const node = (id: string, depth: number, side?: 'left' | 'right'): string => {
    const n = map.nodes[id]!
    const ind = '  '.repeat(depth + 1)
    const text = (n.icon?.kind === 'emoji' ? `${n.icon.value} ` : '') + personLabel(n, map.nodes)
    const a: string[] = [`ID="ID_${xmlAttr(id)}"`, `TEXT="${xmlAttr(text)}"`]
    if (n.collapsed) a.push('FOLDED="true"')
    const pos = depth === 1 ? (n.side ?? side) : undefined
    if (pos) a.push(`POSITION="${pos}"`)
    if (n.style?.color) a.push(`COLOR="${xmlAttr(n.style.color)}"`)
    if (n.style?.fill) a.push(`BACKGROUND_COLOR="${xmlAttr(n.style.fill)}"`)
    if (n.link) a.push(`LINK="${xmlAttr(n.link)}"`)
    const inner: string[] = []
    if (n.style && (n.style.bold || n.style.italic || n.style.fontSize)) {
      inner.push(`${ind}  <font NAME="SansSerif" SIZE="${n.style.fontSize ?? 12}"${n.style.bold ? ' BOLD="true"' : ''}${n.style.italic ? ' ITALIC="true"' : ''}/>`)
    }
    if (n.notes) inner.push(`${ind}  <richcontent TYPE="NOTE"><html><head></head><body>${n.notes.split(/\r?\n/).map((l) => `<p>${xmlText(l)}</p>`).join('')}</body></html></richcontent>`)
    for (const attrs of outConnections.get(id) ?? []) inner.push(`${ind}  <arrowlink ${attrs}/>`)
    const kids = n.children.map((c) => node(c, depth + 1, side))
    if (!inner.length && !kids.length) return `${ind}<node ${a.join(' ')}/>`
    return `${ind}<node ${a.join(' ')}>\n${[...inner, ...kids].join('\n')}\n${ind}</node>`
  }
  const rootNode = map.nodes[map.rootId]!
  const firstLevel = [...rootNode.children, ...floatingIds(map.nodes, map.rootId)]
  const half = Math.ceil(firstLevel.length / 2)
  // attach the floating topics (and keep the original side) as first-level children of a synthetic root body
  const rootAttrs = `ID="ID_${xmlAttr(map.rootId)}" TEXT="${xmlAttr((rootNode.icon?.kind === 'emoji' ? `${rootNode.icon.value} ` : '') + personLabel(rootNode))}"${rootNode.style?.fill ? ` BACKGROUND_COLOR="${xmlAttr(rootNode.style.fill)}"` : ''}${rootNode.style?.color ? ` COLOR="${xmlAttr(rootNode.style.color)}"` : ''}`
  const rootInner: string[] = []
  if (rootNode.notes) rootInner.push(`    <richcontent TYPE="NOTE"><html><head></head><body>${rootNode.notes.split(/\r?\n/).map((l) => `<p>${xmlText(l)}</p>`).join('')}</body></html></richcontent>`)
  for (const attrs of outConnections.get(map.rootId) ?? []) rootInner.push(`    <arrowlink ${attrs}/>`)
  firstLevel.forEach((id, i) => rootInner.push(node(id, 1, i < half ? 'right' : 'left')))
  return `<map version="1.0.1">\n<!-- To view this file, download FreeMind from https://freemind.sourceforge.io -->\n  <node ${rootAttrs}>\n${rootInner.join('\n')}\n  </node>\n</map>\n`
}
