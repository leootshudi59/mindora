/** Images inside JSON files (exported maps, backups): `id → data URL`. */
export type PortableAssets = Record<string, string>

export const STORED_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'] as const

export function toDataUrl(mime: string, bytes: ArrayBuffer): string {
  const b = new Uint8Array(bytes)
  let s = ''
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000))
  return `data:${mime};base64,${btoa(s)}`
}

/** Reads a data URL back. `null` unless it really is one of the image formats Mindora stores, whatever it claims to be. */
export function fromDataUrl(url: string): { mime: string; bytes: ArrayBuffer } | null {
  const comma = url.indexOf(',')
  if (comma < 0 || comma > 64 || !/^data:image\/[a-z+.-]+;base64$/i.test(url.slice(0, comma))) return null
  try {
    const s = atob(url.slice(comma + 1))
    const mime = sniff(s)
    if (!mime) return null
    const b = new Uint8Array(s.length)
    for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i)
    return { mime, bytes: b.buffer }
  } catch {
    return null
  }
}

/** The type of an image from its first bytes. */
function sniff(s: string): (typeof STORED_TYPES)[number] | null {
  if (s.startsWith('\x89PNG\r\n\x1a\n')) return 'image/png'
  if (s.startsWith('\xff\xd8\xff')) return 'image/jpeg'
  if (s.startsWith('GIF87a') || s.startsWith('GIF89a')) return 'image/gif'
  if (s.startsWith('RIFF') && s.slice(8, 12) === 'WEBP') return 'image/webp'
  return null
}

/** The images of an imported file; anything that is not an image is left out. */
export function parsePortableAssets(raw: unknown): PortableAssets {
  const out: PortableAssets = {}
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return out
  for (const [id, url] of Object.entries(raw)) if (typeof url === 'string' && fromDataUrl(url)) out[id] = url
  return out
}
