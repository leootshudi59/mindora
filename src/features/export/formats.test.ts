import { describe, expect, it } from 'vitest'
import { makeMap, t } from '@/test/factory'
import { docOf } from '@/utils/tree'
import * as ops from '@/features/editor/model/operations'
import type { MindMap } from '@/types'
import { toFreemind, toJson, toMarkdown, toMermaid, toText } from './formats'
import { buildPdf, pageSizeFor, PDF_MAX_PT } from './pdf'
import { BACKUP_FORMAT, parseBackupObject, parseJsonImport } from './importers'

const sample = (): MindMap => {
  let m = makeMap(t('Root', [t('Fruit', [t('Apple'), t('Pear (green)')]), t('Veg'), t('Notes & "quotes"')]))
  m = { ...m, title: 'My map', nodes: ops.setNotes(m.nodes, 'Apple', 'Crunchy\nand sweet') }
  m = { ...m, nodes: ops.setLink(m.nodes, 'Veg', 'example.com')! }
  m = { ...m, nodes: ops.setIcon(m.nodes, ['Fruit'], { kind: 'emoji', value: '🍎' }) }
  m = { ...m, nodes: ops.setCollapsed(m.nodes, ['Fruit'], true) }
  const f = ops.addFloating(docOf(m), { x: 300, y: 0 }, 'Loose idea')
  m = { ...m, nodes: f.nodes }
  m = { ...m, connections: [{ id: 'c1', fromId: 'Apple', toId: 'Veg', label: 'vs' }] }
  return m
}

describe('Markdown / text / Mermaid', () => {
  it('exports a hierarchical Markdown list including collapsed branches, notes, links, floating topics and connections', () => {
    const md = toMarkdown(sample())
    expect(md).toContain('# Root')
    expect(md).toContain('- 🍎 Fruit')
    expect(md).toContain('  - Apple')
    expect(md).toContain('    > Crunchy')
    expect(md).toContain('    > and sweet')
    expect(md).toContain('- [Veg](https://example.com/)')
    expect(md).toContain('## Floating topics')
    expect(md).toContain('- Loose idea')
    expect(md).toContain('- Apple → Veg (vs)')
  })

  it('exports plain text', () => {
    expect(toText(sample())).toContain('  - Apple')
  })

  it('exports a valid Mermaid mindmap with quoted labels', () => {
    const out = toMermaid(sample())
    expect(out).toContain('```mermaid\nmindmap')
    expect(out).toContain('(("Root"))')
    expect(out).toContain('["Pear (green)"]') // parentheses are safe inside quotes
    expect(out).toContain('&quot;quotes&quot;') // quotes are escaped
    expect(out).toContain('["Floating topics"]')
    const lines = out.split('\n')
    const start = lines.indexOf('mindmap')
    const end = lines.indexOf('```', start)
    const body = lines.slice(start + 1, end)
    // indentation only ever grows by one level at a time — what Mermaid requires
    let prev = 1
    for (const l of body) {
      const depth = (l.length - l.trimStart().length) / 2
      expect(depth).toBeLessThanOrEqual(prev + 1)
      prev = depth
    }
    expect(body[0]).toMatch(/^ {2}n1\(\(/)
  })
})

describe('JSON export / import', () => {
  it('round-trips a map without losing anything that matters', () => {
    const m = sample()
    const res = parseJsonImport(toJson(m), 'x.json')
    expect(res.kind).toBe('maps')
    if (res.kind !== 'maps') return
    const back = res.maps[0]!.map
    expect(back.id).not.toBe(m.id) // imports never overwrite
    expect(back.title).toBe('My map')
    expect(Object.keys(back.nodes)).toHaveLength(Object.keys(m.nodes).length)
    expect(back.nodes.Apple!.notes).toBe('Crunchy\nand sweet')
    expect(back.nodes.Veg!.link).toBe('https://example.com/')
    expect(back.connections).toHaveLength(1)
    expect(back.nodes.Fruit!.collapsed).toBe(true)
  })

  it('still reads the step-1 export format', () => {
    const step1 = JSON.stringify({ app: 'mindora', version: 1, map: { id: 'm', title: 'Old export', rootId: 'r', nodes: { r: { id: 'r', parentId: null, text: 'R', children: ['a'] }, a: { id: 'a', parentId: 'r', text: 'A', children: [] } } } })
    const res = parseJsonImport(step1)
    expect(res.kind).toBe('maps')
  })

  it('rejects invalid files with clear messages and changes nothing', () => {
    expect(parseJsonImport('not json')).toMatchObject({ kind: 'error' })
    expect(parseJsonImport('[1,2,3]')).toMatchObject({ kind: 'error' })
    expect(parseJsonImport('{"hello":"world"}')).toMatchObject({ kind: 'error' })
    const future = parseJsonImport(JSON.stringify({ app: 'mindora', version: 99, map: { nodes: { a: { id: 'a', text: 'x' } } } }))
    expect(future.kind).toBe('error')
    if (future.kind === 'error') expect(future.errors[0]).toMatch(/newer version/)
  })

  it('validates library backups map by map, skipping the broken ones', () => {
    const good = JSON.parse(JSON.stringify(sample()))
    const out = parseBackupObject({
      app: 'mindora',
      format: BACKUP_FORMAT,
      version: 2,
      maps: [good, { nope: true }, 'garbage'],
      folders: [{ id: 'f1', name: 'Work', parentId: null, createdAt: 1, trashedAt: null }, { oops: 1 }],
    })
    expect(out.kind).toBe('backup')
    if (out.kind !== 'backup') return
    expect(out.backup.maps).toHaveLength(1)
    expect(out.backup.folders).toHaveLength(1)
    expect(out.warnings.length).toBeGreaterThanOrEqual(2)
    expect(parseBackupObject({ maps: [] }).kind).toBe('error')
  })
})

describe('FreeMind export', () => {
  it('writes a FreeMind 1.0.1 document with escaped attributes, folding, notes and cross-links', () => {
    const mm = toFreemind(sample())
    expect(mm.startsWith('<map version="1.0.1">')).toBe(true)
    expect(mm).toContain('TEXT="Notes &amp; &quot;quotes&quot;"')
    expect(mm).toContain('FOLDED="true"')
    expect(mm).toContain('<richcontent TYPE="NOTE">')
    expect(mm).toContain('<arrowlink DESTINATION="ID_Veg"')
    expect(mm).toContain('LINK="https://example.com/"')
    expect(mm).toContain('TEXT="Loose idea"')
  })
})

describe('PDF', () => {
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 0xff, 0xd9])
  it('builds a structurally valid single-page PDF', () => {
    const bytes = buildPdf({ jpeg, pxW: 400, pxH: 300, ptW: 300, ptH: 225, title: 'Café ☕ map' })
    const text = new TextDecoder('latin1').decode(bytes)
    expect(text.startsWith('%PDF-1.4')).toBe(true)
    expect(text.trimEnd().endsWith('%%EOF')).toBe(true)
    expect(text).toContain('/MediaBox [0 0 300 225]')
    expect(text).toContain('/Filter /DCTDecode')
    // every xref entry points exactly at its "N 0 obj"
    const xrefAt = Number(/startxref\n(\d+)/.exec(text)![1])
    expect(text.slice(xrefAt, xrefAt + 4)).toBe('xref')
    const entries = [...text.slice(xrefAt).matchAll(/(\d{10}) 00000 n/g)].map((m) => Number(m[1]))
    expect(entries).toHaveLength(6)
    entries.forEach((off, i) => expect(text.slice(off, off + `${i + 1} 0 obj`.length)).toBe(`${i + 1} 0 obj`))
    // the JPEG bytes are embedded untouched
    const body = Array.from(bytes)
    const at = body.findIndex((_, i) => body[i] === 0xff && body[i + 1] === 0xd8 && body[i + 2] === 0xff && body[i + 3] === 0xe0)
    expect(body.slice(at, at + jpeg.length)).toEqual(Array.from(jpeg))
  })

  it('scales giant maps down to the PDF page limit and keeps the aspect ratio', () => {
    const s = pageSizeFor(40_000, 20_000)
    expect(Math.max(s.ptW, s.ptH)).toBeLessThanOrEqual(PDF_MAX_PT)
    expect(s.ptW / s.ptH).toBeCloseTo(2, 1)
    expect(pageSizeFor(800, 600)).toEqual({ ptW: 600, ptH: 450 })
  })
})
