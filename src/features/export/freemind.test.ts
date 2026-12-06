// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { makeMap, t } from '@/test/factory'
import * as ops from '@/features/editor/model/operations'
import { checkInvariants } from '@/features/editor/model/normalize'
import { toFreemind } from './formats'
import { parseFreemind, parseImportText } from './importers'

const FREEMIND = `<?xml version="1.0" encoding="UTF-8"?>
<map version="1.0.1">
  <node ID="ID_1" TEXT="Central" COLOR="#112233">
    <node ID="ID_2" TEXT="Right branch" POSITION="right" FOLDED="true" LINK="https://example.org">
      <font NAME="SansSerif" SIZE="16" BOLD="true"/>
      <icon BUILTIN="idea"/>
      <node ID="ID_3" TEXT="Hidden child"/>
      <richcontent TYPE="NOTE"><html><head/><body><p>First</p><p>Second</p></body></html></richcontent>
    </node>
    <node ID="ID_4" POSITION="left" BACKGROUND_COLOR="#ffee00">
      <richcontent TYPE="NODE"><html><head/><body><p>Rich   title</p></body></html></richcontent>
      <arrowlink DESTINATION="ID_2" COLOR="#ff0000" MIDDLE_LABEL="leads to"/>
    </node>
    <node ID="ID_5" TEXT="Bad link" LINK="javascript:alert(1)"/>
  </node>
</map>`

describe('FreeMind import', () => {
  it('imports topics, folding, sides, colours, font, notes, links, icons and arrow links', () => {
    const res = parseFreemind(FREEMIND, 'test.mm')
    expect(res.kind).toBe('maps')
    if (res.kind !== 'maps') return
    const m = res.maps[0]!.map
    expect(checkInvariants(m)).toEqual([])
    expect(m.title).toBe('Central')
    const byText = (s: string) => Object.values(m.nodes).find((n) => n.text === s)!
    const right = byText('Right branch')
    expect(right).toMatchObject({ collapsed: true, side: 'right', link: 'https://example.org/', icon: { kind: 'emoji', value: '💡' }, notes: 'First\nSecond' })
    expect(right.style).toMatchObject({ bold: true, fontSize: 16 })
    expect(byText('Hidden child').parentId).toBe(right.id)
    expect(byText('Rich title')).toMatchObject({ side: 'left', style: { fill: '#ffee00' } })
    expect(byText('Bad link').link).toBeUndefined()
    expect(m.nodes[m.rootId]!.style).toMatchObject({ color: '#112233' })
    expect(m.connections).toHaveLength(1)
    expect(m.connections[0]).toMatchObject({ label: 'leads to', style: { color: '#ff0000' } })
    expect(m.nodes[m.connections[0]!.fromId]!.text).toBe('Rich title')
    expect(m.nodes[m.connections[0]!.toId]!.text).toBe('Right branch')
    expect(m.layout).toBe('map')
    expect(m.nodes[m.rootId]!.children.map((c) => m.nodes[c]!.text)).toEqual(['Right branch', 'Rich title', 'Bad link'])
  })

  it('rejects files that are not FreeMind', () => {
    expect(parseFreemind('<html></html>').kind).toBe('error')
    expect(parseFreemind('<map><oops').kind).toBe('error')
    expect(parseFreemind('<map version="1.0.1"></map>').kind).toBe('error')
  })

  it('imports a very deep FreeMind file without a stack overflow', () => {
    const depth = 5000
    const xml = `<map>${'<node TEXT="n">'.repeat(depth)}${'</node>'.repeat(depth)}</map>`
    const res = parseFreemind(xml)
    expect(res.kind).toBe('maps')
    if (res.kind === 'maps') expect(Object.keys(res.maps[0]!.map.nodes)).toHaveLength(depth)
  })

  it('exports and re-imports a map (round trip)', () => {
    let m = makeMap(t('Root', [t('A', [t('A1'), t('A2')]), t('B')]))
    m = { ...m, nodes: ops.setNotes(ops.patchStyle(m.nodes, ['A'], { fill: '#00aa00', bold: true }), 'A1', 'a note') }
    m = { ...m, nodes: ops.setCollapsed(m.nodes, ['A'], true), connections: [{ id: 'c', fromId: 'A1', toId: 'B', label: 'rel' }] }
    const res = parseImportText(toFreemind(m), 'x.mm')
    expect(res.kind).toBe('maps')
    if (res.kind !== 'maps') return
    const back = res.maps[0]!.map
    expect(checkInvariants(back)).toEqual([])
    const find = (s: string) => Object.values(back.nodes).find((n) => n.text === s)!
    expect(Object.keys(back.nodes)).toHaveLength(5)
    expect(find('A')).toMatchObject({ collapsed: true, style: { fill: '#00aa00', bold: true } })
    expect(find('A1').notes).toBe('a note')
    expect(back.connections).toHaveLength(1)
    expect(back.connections[0]!.label).toBe('rel')
  })
})
