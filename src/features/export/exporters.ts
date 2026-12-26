import { StickyNote } from 'lucide-react'
import figtreeUrl from '@fontsource-variable/figtree/files/figtree-latin-wght-normal.woff2?url'
import type { MindMap, MindMapNode } from '@/types'
import { computeLayout, contentBoxes, INDICATOR_W, type LayoutItem } from '@/features/editor/engine/layout'
import { computeBoundaries, computeConnections, computeEdges } from '@/features/editor/engine/paths'
import { imageOf } from '@/features/editor/model/media'
import { lucideIcons } from '@/features/editor/icons'
import type { PortableAssets } from '@/features/media/portable'
import { portableAssets } from '@/services/assets'
import { nodeMetrics } from '@/styles/tokens'
import { dfsOrder } from '@/utils/tree'
import { buildPdf, pageSizeFor } from './pdf'
import { toFreemind, toJson, toMarkdown, toMermaid, toText } from './formats'

export { toFreemind, toJson, toMarkdown, toMermaid, toText }

export type ExportFormat = 'png' | 'svg' | 'pdf' | 'json' | 'md' | 'mermaid' | 'freemind' | 'txt'

export const exportFormats: Array<{ id: ExportFormat; label: string; ext: string; description: string; group: 'image' | 'text' | 'data' }> = [
  { id: 'png', label: 'PNG image', ext: 'png', description: 'The whole map as a picture, 2× resolution', group: 'image' },
  { id: 'svg', label: 'SVG image', ext: 'svg', description: 'Scalable vector graphic, ideal for print and editing', group: 'image' },
  { id: 'pdf', label: 'PDF document', ext: 'pdf', description: 'One page the size of the map, ready to print or share', group: 'image' },
  { id: 'md', label: 'Markdown list', ext: 'md', description: 'Nested bullet list with notes and links', group: 'text' },
  { id: 'mermaid', label: 'Markdown + Mermaid diagram', ext: 'md', description: 'A Mermaid mindmap you can paste into GitHub, Obsidian…', group: 'text' },
  { id: 'txt', label: 'Plain text', ext: 'txt', description: 'Indented outline of every topic', group: 'text' },
  { id: 'json', label: 'Mindora JSON', ext: 'json', description: 'Complete map data — can be imported back', group: 'data' },
  { id: 'freemind', label: 'FreeMind', ext: 'mm', description: 'Open the map in FreeMind and compatible tools', group: 'data' },
]

export interface RenderOptions {
  /** Show collapsed branches expanded (default: the map as it is displayed). */
  expandAll?: boolean
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const n2 = (v: number) => Math.round(v * 100) / 100

let fontCss: Promise<string> | null = null
/** Figtree embedded as a data URL so the exported image doesn't depend on installed fonts. */
function embeddedFont(): Promise<string> {
  fontCss ??= fetch(figtreeUrl)
    .then((r) => r.blob())
    .then(
      (b) =>
        new Promise<string>((resolve, reject) => {
          const fr = new FileReader()
          fr.addEventListener('load', () => resolve(`@font-face{font-family:'Figtree Variable';font-weight:300 900;src:url(${fr.result}) format('woff2');}`))
          fr.addEventListener('error', () => reject(fr.error))
          fr.readAsDataURL(b)
        }),
    )
    .catch(() => '')
  return fontCss
}

/** Lucide icons as inline SVG markup (loaded on demand: only exports need the server renderer). */
async function iconMarkup(names: string[], color: string): Promise<Record<string, string>> {
  const out: Record<string, string> = {}
  if (!names.length) return out
  const [{ createElement }, { renderToStaticMarkup }] = await Promise.all([import('react'), import('react-dom/server')])
  for (const name of new Set(names)) {
    const Cmp = name === 'StickyNote' ? StickyNote : lucideIcons[name] // notes are not in the icon picker
    if (Cmp) out[name] = renderToStaticMarkup(createElement(Cmp, { size: 16, strokeWidth: 2.25, color }))
  }
  return out
}

const withoutCollapsed = (nodes: MindMap['nodes']): MindMap['nodes'] => {
  const out: MindMap['nodes'] = {}
  for (const id in nodes) {
    const n = nodes[id]!
    out[id] = n.collapsed ? { ...n, collapsed: false } : n
  }
  return out
}

/** Standalone SVG of the **entire** map: it is sized to its content, not to the visible area. */
export async function toSvg(map: MindMap, opts: RenderOptions = {}): Promise<{ svg: string; width: number; height: number }> {
  const nodes = opts.expandAll ? withoutCollapsed(map.nodes) : map.nodes
  const layout = computeLayout({ nodes, rootId: map.rootId, layout: map.layout, themeId: map.themeId })
  const edges = computeEdges(layout)
  const boundaries = computeBoundaries(map.boundaries, layout, (id) => nodes[id]?.children ?? [])
  const connections = computeConnections(map.connections, layout)

  // bounds: topics + boundaries + the reach of cross-connections
  const b = { ...layout.bounds }
  const grow = (x: number, y: number) => {
    b.minX = Math.min(b.minX, x)
    b.maxX = Math.max(b.maxX, x)
    b.minY = Math.min(b.minY, y)
    b.maxY = Math.max(b.maxY, y)
  }
  for (const bd of boundaries) {
    grow(bd.rect.x, bd.rect.y - 16)
    grow(bd.rect.x + bd.rect.w, bd.rect.y + bd.rect.h)
  }
  for (const c of connections) {
    grow(c.control.x, c.control.y)
    grow(c.start.x, c.start.y)
    grow(c.end.x, c.end.y)
  }

  const names: string[] = []
  for (const id of layout.order) {
    const ic = nodes[id]?.icon
    if (ic?.kind === 'lucide') names.push(ic.value)
  }
  const dark = layout.theme.dark
  const icons = await iconMarkup(names, dark ? '#e9e9f6' : '#1f1e30')
  const glyphs = await iconMarkup(['Link2', 'StickyNote'], dark ? '#e9e9f6' : '#1f1e30')

  // only the pictures that are visible, embedded so that the file stands on its own
  const images = await portableAssets([{ nodes: Object.fromEntries(layout.order.map((id) => [id, nodes[id]!])) }])

  const parts: string[] = []
  for (const bd of boundaries) {
    parts.push(`<rect x="${n2(bd.rect.x)}" y="${n2(bd.rect.y)}" width="${n2(bd.rect.w)}" height="${n2(bd.rect.h)}" rx="18" fill="${bd.color}" fill-opacity="0.07" stroke="${bd.color}" stroke-opacity="0.7" stroke-width="2" stroke-dasharray="7 6"/>`)
    if (bd.label) parts.push(`<text x="${n2(bd.rect.x + 14)}" y="${n2(bd.rect.y - 7)}" font-size="12" font-weight="600" fill="${bd.color}">${esc(bd.label)}</text>`)
  }
  for (const e of edges) {
    parts.push(
      e.filled
        ? `<path d="${e.d}" fill="${e.color}"/>`
        : `<path d="${e.d}" fill="none" stroke="${e.color}" stroke-width="${e.strokeWidth}" stroke-linecap="round"${e.dasharray ? ` stroke-dasharray="${e.dasharray}"` : ''}/>`,
    )
  }
  for (const { knot } of edges) {
    if (knot?.rings) parts.push(`<path d="${knot.rings}" fill="${knot.fill}" stroke="${knot.color}" stroke-width="2"/>`)
    if (knot?.slash) parts.push(`<path d="${knot.slash}" stroke="${knot.fill}" stroke-width="6" stroke-linecap="round"/><path d="${knot.slash}" stroke="${knot.color}" stroke-width="2" stroke-linecap="round"/>`)
  }
  for (const c of connections) {
    parts.push(`<path d="${c.d}" fill="none" stroke="${c.color}" stroke-width="${c.width}" stroke-linecap="round"${c.dasharray ? ` stroke-dasharray="${c.dasharray}"` : ''}/>`)
    for (const a of c.arrows) parts.push(`<path d="${a}" fill="${c.color}"/>`)
    if (c.label) {
      const w = c.label.length * 6.6 + 16
      parts.push(`<rect x="${n2(c.mid.x - w / 2)}" y="${n2(c.mid.y - 11)}" width="${n2(w)}" height="22" rx="11" fill="${layout.theme.canvas}" stroke="${c.color}" stroke-width="1.5"/>`)
      parts.push(`<text x="${n2(c.mid.x)}" y="${n2(c.mid.y)}" text-anchor="middle" dominant-baseline="central" font-size="12" font-weight="600" fill="${dark ? '#e9e9f6' : '#1f1e30'}">${esc(c.label)}</text>`)
    }
  }

  for (const id of layout.order) {
    const it = layout.items[id]!
    const n = nodes[id]!
    parts.push(renderNode(it, n, icons, glyphs, images))
  }

  const pad = 56
  const w = Math.ceil(b.maxX - b.minX + pad * 2)
  const h = Math.ceil(b.maxY - b.minY + pad * 2)
  const css = await embeddedFont()
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${n2(b.minX - pad)} ${n2(b.minY - pad)} ${w} ${h}">` +
    `<style>${css} text{font-family:'Figtree Variable','Figtree',system-ui,sans-serif;white-space:pre}</style>` +
    `<rect x="${n2(b.minX - pad)}" y="${n2(b.minY - pad)}" width="${w}" height="${h}" fill="${layout.theme.canvas}"/>` +
    parts.join('') +
    `</svg>`
  return { svg, width: w, height: h }
}

function renderNode(it: LayoutItem, n: MindMapNode, icons: Record<string, string>, glyphs: Record<string, string>, images: PortableAssets): string {
  const s = it.style
  const out: string[] = []
  const isLine = s.shape === 'line' && !s.fill
  if (s.fill || (!isLine && s.border)) {
    out.push(
      `<rect x="${n2(it.x)}" y="${n2(it.y)}" width="${n2(it.w)}" height="${n2(it.h)}" rx="${n2(Math.min(s.radius, it.h / 2))}" fill="${s.fill ?? 'none'}"${s.border && !isLine ? ` stroke="${s.border}" stroke-width="${s.borderWidth}"` : ''}/>`,
    )
  }
  if (isLine) out.push(`<rect x="${n2(it.x)}" y="${n2(it.y + it.h - s.borderWidth)}" width="${n2(it.w)}" height="${s.borderWidth}" rx="1" fill="${s.border ?? s.branchColor}"/>`)
  const lh = s.fontSize * 1.3
  const { image, row } = contentBoxes(it)
  const src = image && images[imageOf(n)!.assetId]
  if (image && src) {
    const box = `x="${n2(image.x)}" y="${n2(image.y)}" width="${n2(image.w)}" height="${n2(image.h)}"`
    const alt = imageOf(n)!.alt
    out.push(`<clipPath id="clip-${esc(it.id)}"><rect ${box} rx="6"/></clipPath><image href="${src}" ${box} preserveAspectRatio="xMidYMid slice" clip-path="url(#clip-${esc(it.id)})">${alt ? `<title>${esc(alt)}</title>` : ''}</image>`)
  }
  const mid = row.y + row.h / 2
  let x = row.x + s.padX
  if (n.icon?.kind === 'emoji') {
    out.push(`<text x="${n2(x)}" y="${n2(mid)}" font-size="16" dominant-baseline="central">${esc(n.icon.value)}</text>`)
    x += 26
  } else if (n.icon?.kind === 'lucide' && icons[n.icon.value]) {
    out.push(`<g transform="translate(${n2(x)} ${n2(mid - 8)})">${icons[n.icon.value]}</g>`)
    x += 26
  }
  if (it.details) out.push(renderPerson(it, x, row, n))
  const top = mid - (it.lines.length * lh) / 2
  // under an image the lines are centred
  const textRight = row.x + row.w - s.padX - (n.link ? INDICATOR_W : 0) - (n.notes ? INDICATOR_W : 0)
  const [tx, anchor] = image ? [(x + textRight) / 2, ' text-anchor="middle"'] : [x, '']
  if (!it.details) it.lines.forEach((line, i) => {
    if (!line) return
    out.push(
      `<text x="${n2(tx)}" y="${n2(top + (i + 0.5) * lh)}"${anchor} fill="${s.color}" font-size="${s.fontSize}" font-weight="${s.fontWeight}"${s.italic ? ' font-style="italic"' : ''} dominant-baseline="central">${esc(line)}</text>`,
    )
  })
  // note / link indicators at the end of the topic
  let mx = row.x + row.w - s.padX - (n.link ? INDICATOR_W : 0) - (n.notes ? INDICATOR_W : 0) + 2
  for (const [flag, name] of [[n.link, 'Link2'], [n.notes, 'StickyNote']] as const) {
    if (!flag) continue
    if (glyphs[name]) out.push(`<g transform="translate(${n2(mx)} ${n2(mid - 8)})" opacity="0.72" color="${s.color}">${glyphs[name].replace(/stroke="[^"]*"/, `stroke="${s.color}"`)}</g>`)
    mx += INDICATOR_W
  }
  // collapsed branch: count badge
  if (it.collapsed) {
    const left = it.side === 'left'
    const cx = it.details ? it.x + it.w / 2 : left ? it.x - 18 : it.x + it.w + 18
    const cy = it.details ? it.y + it.h + 18 : isLine ? it.y + it.h : it.y + it.h / 2
    out.push(`<circle cx="${n2(cx)}" cy="${n2(cy)}" r="10" fill="#ffffff" stroke="${s.branchColor}" stroke-width="2"/>`)
    out.push(`<text x="${n2(cx)}" y="${n2(cy)}" text-anchor="middle" dominant-baseline="central" font-size="11" font-weight="700" fill="${s.branchColor}">${it.descendants}</text>`)
  }
  return out.join('')
}

/** The brand colour (`--mm-brand`), for the "Me" tag. */
const ME_COLOR = '#1a40ff'

/** A person of a family tree: the name, then the facts in smaller type, centred like in the editor. */
function renderPerson(it: LayoutItem, left: number, row: { x: number; y: number; w: number; h: number }, n: MindMapNode): string {
  const s = it.style
  const { detailFont, detailLine, detailWeight } = nodeMetrics.person
  const lh = s.fontSize * nodeMetrics.lineHeight
  const right = row.x + row.w - s.padX - (n.link ? INDICATOR_W : 0) - (n.notes ? INDICATOR_W : 0)
  const cx = n2((left + right) / 2)
  const top = row.y + (row.h - it.lines.length * lh - it.details!.length * detailLine) / 2
  const line = (t: string, y: number, attrs: string) => `<text x="${cx}" y="${n2(y)}" fill="${s.color}" text-anchor="middle" dominant-baseline="central" ${attrs}>${esc(t)}</text>`
  return [
    ...it.lines.map((l, i) => line(l, top + (i + 0.5) * lh, `font-size="${s.fontSize}" font-weight="${s.fontWeight}"${s.italic ? ' font-style="italic"' : ''}${n.text.trim() ? '' : ' opacity="0.5"'}`)),
    ...it.details!.map((l, i) => line(l, top + it.lines.length * lh + (i + 0.5) * detailLine, `font-size="${detailFont}" font-weight="${detailWeight}" opacity="0.72"`)),
    ...(n.person?.isMe
      ? [`<rect x="${n2(it.x + 12)}" y="${n2(it.y - 9)}" width="30" height="18" rx="9" fill="${ME_COLOR}"/><text x="${n2(it.x + 27)}" y="${n2(it.y)}" fill="#ffffff" text-anchor="middle" dominant-baseline="central" font-size="11" font-weight="700">Me</text>`]
      : []),
  ].join('')
}

/** Largest bitmap we ask the browser for (longest side / total pixels). */
const MAX_SIDE = 16_384
const MAX_PIXELS = 120_000_000

async function rasterize(map: MindMap, scale: number, opts: RenderOptions, mime: 'image/png' | 'image/jpeg', quality = 0.92): Promise<{ blob: Blob; pxW: number; pxH: number; width: number; height: number }> {
  const { svg, width, height } = await toSvg(map, opts)
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }))
  try {
    const img = new Image()
    img.decoding = 'async'
    img.src = url
    await img.decode()
    // stay inside what browsers can allocate, whatever the size of the map
    const s = Math.min(scale, MAX_SIDE / Math.max(width, height), Math.sqrt(MAX_PIXELS / (width * height)))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(width * s))
    canvas.height = Math.max(1, Math.round(height * s))
    const ctx = canvas.getContext('2d')!
    ctx.scale(canvas.width / width, canvas.height / height)
    ctx.drawImage(img, 0, 0, width, height)
    const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Image encoding failed'))), mime, quality))
    return { blob, pxW: canvas.width, pxH: canvas.height, width, height }
  } finally {
    URL.revokeObjectURL(url)
  }
}

export async function toPng(map: MindMap, scale = 2, opts: RenderOptions = {}): Promise<Blob> {
  return (await rasterize(map, scale, opts, 'image/png')).blob
}

export async function toPdf(map: MindMap, opts: RenderOptions = {}): Promise<Blob> {
  const r = await rasterize(map, 2, opts, 'image/jpeg', 0.93)
  const { ptW, ptH } = pageSizeFor(r.width, r.height)
  const bytes = buildPdf({ jpeg: new Uint8Array(await r.blob.arrayBuffer()), pxW: r.pxW, pxH: r.pxH, ptW, ptH, title: map.title })
  return new Blob([bytes as BlobPart], { type: 'application/pdf' })
}

/** Number of topics that will appear in text exports. */
export const topicCount = (map: MindMap) => dfsOrder(map.nodes, map.rootId).length

