function parse(hex: string): [number, number, number] {
  let h = hex.replace('#', '')
  if (h.length === 3) h = h.split('').map((c) => c + c).join('')
  const n = parseInt(h, 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

/** Relative luminance (WCAG). */
export function luminance(hex: string): number {
  const [r, g, b] = parse(hex).map((v) => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }) as [number, number, number]
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** Readable text colour (white or ink) for a given background. */
export function readableOn(bg: string): string {
  return luminance(bg) > 0.42 ? '#1f1e30' : '#ffffff'
}

/** Mix `hex` with white (amount 0..1 → lighter). */
export function tint(hex: string, amount: number): string {
  const [r, g, b] = parse(hex)
  const m = (v: number) => Math.round(v + (255 - v) * amount)
  return `#${[m(r), m(g), m(b)].map((v) => v.toString(16).padStart(2, '0')).join('')}`
}
