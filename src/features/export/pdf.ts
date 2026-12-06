/**
 * Minimal PDF writer: one page holding one JPEG picture. No dependency, no licence to worry about.
 * The page is the size of the map (1 CSS px = 0.75 pt), so it prints 1:1 and scales cleanly.
 */

const enc = new TextEncoder()

/** PDF text string: UTF-16BE hex, so any title (accents, emoji) is stored correctly. */
function pdfTitle(s: string): string {
  let hex = 'FEFF'
  for (let i = 0; i < s.length; i++) hex += s.charCodeAt(i).toString(16).padStart(4, '0')
  return `<${hex}>`
}

export interface PdfInput {
  jpeg: Uint8Array
  /** pixel size of the JPEG */
  pxW: number
  pxH: number
  /** page size in points */
  ptW: number
  ptH: number
  title?: string
}

/** PDF page size limit (Acrobat): 14 400 pt. Larger pages are scaled down, keeping the aspect ratio. */
export const PDF_MAX_PT = 14400

export function pageSizeFor(pxW: number, pxH: number): { ptW: number; ptH: number } {
  let ptW = pxW * 0.75
  let ptH = pxH * 0.75
  const k = Math.min(1, PDF_MAX_PT / Math.max(ptW, ptH))
  ptW *= k
  ptH *= k
  return { ptW: Math.max(36, Math.round(ptW * 100) / 100), ptH: Math.max(36, Math.round(ptH * 100) / 100) }
}

export function buildPdf(i: PdfInput): Uint8Array {
  const parts: Uint8Array[] = []
  const offsets: number[] = []
  let length = 0
  const push = (p: Uint8Array | string) => {
    const b = typeof p === 'string' ? enc.encode(p) : p
    parts.push(b)
    length += b.length
  }
  const obj = (n: number, body: Array<Uint8Array | string>) => {
    offsets[n] = length
    push(`${n} 0 obj\n`)
    for (const b of body) push(b)
    push('\nendobj\n')
  }
  push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n')
  obj(1, ['<< /Type /Catalog /Pages 2 0 R >>'])
  obj(2, ['<< /Type /Pages /Kids [3 0 R] /Count 1 >>'])
  obj(3, [`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${i.ptW} ${i.ptH}] /Resources << /XObject << /Im0 4 0 R >> /ProcSet [/PDF /ImageC] >> /Contents 5 0 R >>`])
  obj(4, [`<< /Type /XObject /Subtype /Image /Width ${i.pxW} /Height ${i.pxH} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${i.jpeg.length} >>\nstream\n`, i.jpeg, '\nendstream'])
  const content = `q\n${i.ptW} 0 0 ${i.ptH} 0 0 cm\n/Im0 Do\nQ`
  obj(5, [`<< /Length ${content.length} >>\nstream\n${content}\nendstream`])
  obj(6, [`<< /Title ${pdfTitle(i.title ?? 'Mind map')} /Producer (Mindora) /Creator (Mindora) >>`])
  const xrefAt = length
  push(`xref\n0 7\n0000000000 65535 f \n`)
  for (let n = 1; n <= 6; n++) push(`${String(offsets[n]).padStart(10, '0')} 00000 n \n`)
  push(`trailer\n<< /Size 7 /Root 1 0 R /Info 6 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`)
  const out = new Uint8Array(length)
  let at = 0
  for (const p of parts) {
    out.set(p, at)
    at += p.length
  }
  return out
}
