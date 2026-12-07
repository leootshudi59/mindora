import { nodeMetrics } from '@/styles/tokens'

export type NodeKind = 'root' | 'main' | 'sub'

const FONT_FAMILY = `'Figtree Variable', 'Figtree', system-ui, sans-serif`

let ctx: CanvasRenderingContext2D | null = null
const cache = new Map<string, number>()
let cacheEpoch = 0

function getCtx(): CanvasRenderingContext2D | null {
  if (ctx) return ctx
  if (typeof document === 'undefined') return null
  ctx = document.createElement('canvas').getContext('2d')
  return ctx
}

/** Call when web fonts finished loading so cached widths are discarded. */
export function resetMeasureCache(): void {
  cache.clear()
  cacheEpoch++
}
export function measureEpoch(): number {
  return cacheEpoch
}

export function textWidth(text: string, fontSize: number, weight: number, italic: boolean): number {
  const font = `${italic ? 'italic ' : ''}${weight} ${fontSize}px ${FONT_FAMILY}`
  const key = `${font}|${text}`
  const hit = cache.get(key)
  if (hit !== undefined) return hit
  const c = getCtx()
  let w: number
  if (c) {
    c.font = font
    w = c.measureText(text).width
  } else {
    w = text.length * fontSize * 0.56
  }
  cache.set(key, w)
  return w
}

/** Greedy word wrap. Returns the lines and the widest line. */
export function wrapText(text: string, maxWidth: number, fontSize: number, weight: number, italic: boolean): { lines: string[]; width: number } {
  const out: string[] = []
  let widest = 0
  for (const para of text.split('\n')) {
    if (para === '') {
      out.push('')
      continue
    }
    let line = ''
    for (const word of para.split(/(\s+)/)) {
      if (word === '') continue
      const trial = line + word
      if (textWidth(trial.trimEnd(), fontSize, weight, italic) <= maxWidth || line === '') {
        line = trial
        // a single over-long word: hard-break by characters
        while (textWidth(line, fontSize, weight, italic) > maxWidth && line.length > 1) {
          let cut = line.length - 1
          while (cut > 1 && textWidth(line.slice(0, cut), fontSize, weight, italic) > maxWidth) cut--
          out.push(line.slice(0, cut))
          widest = Math.max(widest, textWidth(line.slice(0, cut), fontSize, weight, italic))
          line = line.slice(cut)
        }
      } else {
        const trimmed = line.trimEnd()
        out.push(trimmed)
        widest = Math.max(widest, textWidth(trimmed, fontSize, weight, italic))
        line = word.trimStart()
      }
    }
    const trimmed = line.trimEnd()
    out.push(trimmed)
    widest = Math.max(widest, textWidth(trimmed, fontSize, weight, italic))
  }
  return { lines: out, width: widest }
}

export interface MeasureInput {
  text: string
  kind: NodeKind
  fontSize: number
  weight: number
  italic: boolean
  padX: number
  padY: number
  hasIcon: boolean
  /** extra room on the right for the note / link indicators (px) */
  extraRight?: number
}

export interface Measured {
  w: number
  h: number
  lines: string[]
  textWidth: number
}

const MIN_W: Record<NodeKind, number> = { root: 96, main: 56, sub: 36 }
const MIN_H: Record<NodeKind, number> = { root: 52, main: 36, sub: 28 }

export function measureNode(i: MeasureInput): Measured {
  const m = nodeMetrics[i.kind]
  const iconW = (i.hasIcon ? nodeMetrics.iconSize + 8 : 0) + (i.extraRight ?? 0)
  const maxText = m.maxWidth - i.padX * 2 - iconW
  const { lines, width } = wrapText(i.text, maxText, i.fontSize, i.weight, i.italic)
  const tw = Math.ceil(width) + 2
  const textH = lines.length * i.fontSize * nodeMetrics.lineHeight
  const w = Math.max(MIN_W[i.kind], Math.ceil(tw + i.padX * 2 + iconW))
  const h = Math.max(MIN_H[i.kind], Math.ceil(textH + i.padY * 2), i.hasIcon ? nodeMetrics.iconSize + i.padY * 2 : 0)
  return { w, h, lines, textWidth: tw }
}
