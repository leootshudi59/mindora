import type { MindMapNode, NodeMedia } from '@/types'

/** Images of topics: pure helpers. The bytes live in the `assets` store (see `services/assets.ts`). */

export const IMAGE_MIN = 24
export const IMAGE_MAX = 1200
/** Longest side of the ready-made sizes. */
export const IMAGE_SIZES = [
  { label: 'Small', side: 96 },
  { label: 'Medium', side: 200 },
  { label: 'Large', side: 360 },
] as const

export interface TopicImage extends NodeMedia {
  width: number
  height: number
}

/** The image shown in a topic, if any. */
export function imageOf(node: Pick<MindMapNode, 'media'> | undefined): TopicImage | null {
  const m = node?.media?.[0]
  return m ? { ...m, width: m.width ?? 160, height: m.height ?? 120 } : null
}

/** Scales a size so that its longest side is `side`, keeping the proportions. */
export function fitSide(width: number, height: number, side: number): { width: number; height: number } {
  const k = Math.min(IMAGE_MAX, side) / Math.max(width, height)
  // a very long and thin picture must remain visible
  return { width: Math.max(8, Math.round(width * k)), height: Math.max(8, Math.round(height * k)) }
}

/** What stands for an image in text formats. */
export function imageLabel(node: Pick<MindMapNode, 'media'>): string {
  const m = imageOf(node)
  return m ? `[${m.alt || 'Image'}]` : ''
}

export function sanitizeMedia(v: unknown): NodeMedia[] | undefined {
  if (!Array.isArray(v)) return undefined
  const out: NodeMedia[] = []
  for (const m of v as Array<Partial<Record<keyof NodeMedia, unknown>> | null>) {
    if (typeof m !== 'object' || m === null || typeof m.assetId !== 'string' || !m.assetId) continue
    const item: NodeMedia = { assetId: m.assetId }
    if (typeof m.alt === 'string' && m.alt.trim()) item.alt = m.alt
    const { width: w, height: h } = m
    if (typeof w === 'number' && typeof h === 'number' && Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0) {
      Object.assign(item, Math.max(w, h) > IMAGE_MAX ? fitSide(w, h, IMAGE_MAX) : { width: Math.max(8, w), height: Math.max(8, h) })
    }
    out.push(item)
  }
  return out.length ? out : undefined
}

/** Ids of the images used by some topics (tolerates raw stored records). */
export function usedAssets(nodes: Record<string, MindMapNode> | undefined, into = new Set<string>()): Set<string> {
  for (const id in nodes) for (const m of nodes[id]?.media ?? []) into.add(m.assetId)
  return into
}

/** Points the topics to the ids their images were stored under. */
export function remapAssets(nodes: Record<string, MindMapNode>, ids: ReadonlyMap<string, string>): Record<string, MindMapNode> {
  const out: Record<string, MindMapNode> = {}
  for (const id in nodes) {
    const n = nodes[id]!
    out[id] = n.media ? { ...n, media: n.media.map((m) => ({ ...m, assetId: ids.get(m.assetId) ?? m.assetId })) } : n
  }
  return out
}
