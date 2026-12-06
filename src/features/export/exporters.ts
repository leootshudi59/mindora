import figtreeUrl from '@fontsource-variable/figtree/files/figtree-latin-wght-normal.woff2?url'
import type { MindMap } from '@/types'
import { computeLayout } from '@/features/editor/engine/layout'
import { computeEdges } from '@/features/editor/engine/paths'
import { dfsOrder } from '@/utils/tree'

export type ExportFormat = 'png' | 'svg' | 'md' | 'txt' | 'json'

export const exportFormats: Array<{ id: ExportFormat; label: string; ext: string; description: string }> = [
  { id: 'png', label: 'PNG image', ext: 'png', description: 'Picture of the map as currently shown (2× resolution)' },
  { id: 'svg', label: 'SVG image', ext: 'svg', description: 'Scalable vector graphic, ideal for print' },
  { id: 'md', label: 'Markdown', ext: 'md', description: 'Nested outline of every topic' },
  { id: 'txt', label: 'Plain text', ext: 'txt', description: 'Indented outline of every topic' },
  { id: 'json', label: 'JSON backup', ext: 'json', description: 'Complete map data, including styles' },
]

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

export function toJson(map: MindMap): string {
  return JSON.stringify({ app: 'mindora', version: 1, map }, null, 2)
}

function outline(map: MindMap, bullet: (depth: number, text: string) => string): string {
  const lines: string[] = []
  const walk = (id: string, depth: number) => {
    const n = map.nodes[id]
    if (!n) return
    lines.push(bullet(depth, n.text.replace(/\n+/g, ' ')))
    n.children.forEach((c) => walk(c, depth + 1))
  }
  walk(map.rootId, 0)
  return lines.join('\n') + '\n'
}

export const toMarkdown = (map: MindMap) => outline(map, (d, t) => (d === 0 ? `# ${t}\n` : `${'  '.repeat(d - 1)}- ${t}`))
export const toText = (map: MindMap) => outline(map, (d, t) => `${'  '.repeat(d)}${d ? '- ' : ''}${t}`)

let fontCss: Promise<string> | null = null
/** Figtree embedded as a data URL so the exported image doesn't depend on installed fonts. */
function embeddedFont(): Promise<string> {
  fontCss ??= fetch(figtreeUrl)
    .then((r) => r.blob())
    .then(
      (b) =>
        new Promise<string>((resolve, reject) => {
          const fr = new FileReader()
          fr.onload = () => resolve(`@font-face{font-family:'Figtree Variable';font-weight:300 900;src:url(${fr.result}) format('woff2');}`)
          fr.onerror = () => reject(fr.error)
          fr.readAsDataURL(b)
        }),
    )
    .catch(() => '')
  return fontCss
}

export async function toSvg(map: MindMap): Promise<{ svg: string; width: number; height: number }> {
  const layout = computeLayout({ nodes: map.nodes, rootId: map.rootId, layout: map.layout, themeId: map.themeId })
  const edges = computeEdges(layout)
  const pad = 56
  const b = layout.bounds
  const w = Math.ceil(b.maxX - b.minX + pad * 2)
  const h = Math.ceil(b.maxY - b.minY + pad * 2)
  const parts: string[] = []
  for (const e of edges) {
    parts.push(e.filled ? `<path d="${e.d}" fill="${e.color}"/>` : `<path d="${e.d}" fill="none" stroke="${e.color}" stroke-width="${e.strokeWidth}" stroke-linecap="round"/>`)
  }
  for (const id of layout.order) {
    const it = layout.items[id]!
    const s = it.style
    const n = map.nodes[id]!
    const isLine = s.shape === 'line' && !s.fill
    if (s.fill || (!isLine && s.border)) {
      parts.push(`<rect x="${it.x}" y="${it.y}" width="${it.w}" height="${it.h}" rx="${Math.min(s.radius, it.h / 2)}" fill="${s.fill ?? 'none'}"${s.border && !isLine ? ` stroke="${s.border}" stroke-width="2"` : ''}/>`)
    }
    if (isLine) parts.push(`<rect x="${it.x}" y="${it.y + it.h - 2}" width="${it.w}" height="2" rx="1" fill="${s.border ?? s.branchColor}"/>`)
    const lh = s.fontSize * 1.3
    const iconW = n.icon ? 26 : 0
    if (n.icon?.kind === 'emoji') parts.push(`<text x="${it.x + s.padX}" y="${it.y + it.h / 2}" font-size="16" dominant-baseline="central">${esc(n.icon.value)}</text>`)
    const top = it.y + (it.h - it.lines.length * lh) / 2
    it.lines.forEach((line, i) => {
      if (!line) return
      parts.push(
        `<text x="${it.x + s.padX + iconW}" y="${top + (i + 0.5) * lh}" fill="${s.color}" font-size="${s.fontSize}" font-weight="${s.fontWeight}"${s.italic ? ' font-style="italic"' : ''} dominant-baseline="central">${esc(line)}</text>`,
      )
    })
  }
  const css = await embeddedFont()
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${b.minX - pad} ${b.minY - pad} ${w} ${h}">` +
    `<style>${css} text{font-family:'Figtree Variable','Figtree',system-ui,sans-serif;white-space:pre}</style>` +
    `<rect x="${b.minX - pad}" y="${b.minY - pad}" width="${w}" height="${h}" fill="${layout.theme.canvas}"/>` +
    parts.join('') +
    `</svg>`
  return { svg, width: w, height: h }
}

export async function toPng(map: MindMap, scale = 2): Promise<Blob> {
  const { svg, width, height } = await toSvg(map)
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }))
  try {
    const img = new Image()
    img.decoding = 'async'
    img.src = url
    await img.decode()
    // keep the bitmap within what browsers can allocate
    const s = Math.min(scale, 8192 / Math.max(width, height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(width * s)
    canvas.height = Math.round(height * s)
    const ctx = canvas.getContext('2d')!
    ctx.scale(s, s)
    ctx.drawImage(img, 0, 0, width, height)
    return await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG encoding failed'))), 'image/png'))
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** Number of topics that will appear in text exports. */
export const topicCount = (map: MindMap) => dfsOrder(map.nodes, map.rootId).length
