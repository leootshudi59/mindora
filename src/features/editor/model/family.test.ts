import { describe, expect, it } from 'vitest'
import { makeMap, t } from '@/test/factory'
import { buildMap, n } from '@/services/specBuilder'
import { getTemplate, instantiateTemplate } from '@/services/templates'
import type { MindMap } from '@/types'
import { cloneMap, docOf, type Doc } from '@/utils/tree'
import { computeLayout } from '../engine/layout'
import { computeEdges } from '../engine/paths'
import { computeDrop } from '../engine/dnd'
import { toMarkdown } from '@/features/export/formats'
import { parseJsonImport } from '@/features/export/importers'
import { toJson } from '@/features/export/formats'
import { extractClip, pasteClip } from './clipboard'
import { offspringOf, otherParentOf, personIssue, personLines, spousesOf } from './family'
import { checkInvariants, parseMap } from './normalize'
import * as ops from './operations'

/** Jean + Marie → Paul (+ Anne → Léa, Tom), Luc. Ids equal the names. */
const family = (): MindMap => {
  const p = (name: string, kids: ReturnType<typeof n>[] = [], spouses: ReturnType<typeof n>[] = []) => n(name, kids, { id: name, spouses })
  return buildMap({ title: 'F', layout: 'family', ageMinutes: 0, root: p('Jean', [p('Paul', [p('Léa'), p('Tom')], [p('Anne')]), p('Luc')], [p('Marie')]) })
}
const ok = (m: MindMap, d: Doc) => expect(checkInvariants({ ...m, ...d })).toEqual([])
const layoutOf = (m: MindMap, d: Doc = docOf(m)) => computeLayout({ nodes: d.nodes, rootId: d.rootId, layout: 'family', themeId: 'classic' })
const names = (d: Doc, ids: string[]) => ids.map((i) => d.nodes[i]!.text)

describe('a person', () => {
  it('is described by "née", birth and death, with whatever is known', () => {
    expect(personLines({ maidenName: 'Martin', birthYear: 1923, birthPlace: 'Lyon', deathYear: 1998, deathPlace: 'Paris' })).toEqual(['née Martin', '° 1923, Lyon', '† 1998, Paris'])
    expect(personLines({ birthYear: 1950 })).toEqual(['° 1950'])
    expect(personLines({ deathPlace: ' Nice ' })).toEqual(['† Nice'])
    expect(personLines(undefined)).toEqual([])
  })
  it('gets a hint, not a refusal, for impossible years', () => {
    expect(personIssue({ birthYear: 1950, deathYear: 1940 })).toMatch(/before/)
    expect(personIssue({ birthYear: 3000 }, 2026)).toMatch(/future/)
    expect(personIssue({ birthYear: 1950, deathYear: 1950 }, 2026)).toBeNull()
  })
  it('keeps, edits and clears details', () => {
    const m = family()
    let nodes = ops.setPerson(m.nodes, 'Marie', { maidenName: 'Martin', birthYear: 1923 })
    nodes = ops.setPerson(nodes, 'Marie', { birthYear: undefined })
    expect(nodes.Marie!.person).toEqual({ maidenName: 'Martin' })
    expect(ops.setPerson(nodes, 'Marie', { maidenName: undefined }).Marie!.person).toBeUndefined()
  })
})

describe('family operations', () => {
  it('adds children to a couple, from either spouse', () => {
    const m = family()
    for (const from of ['Jean', 'Marie']) {
      const r = ops.addChild(m.nodes, from, 'Zoé')
      expect(r.nodes[r.id]).toMatchObject({ parentId: 'Jean' })
      expect(otherParentOf(r.nodes, r.id)).toBe('Marie')
      ok(m, { ...docOf(m), nodes: r.nodes })
    }
  })
  it('a second marriage does not change who the first children belong to', () => {
    const m = family()
    const s = ops.addSpouse(m.nodes, 'Jean', 'Rose')
    expect(otherParentOf(s.nodes, 'Paul')).toBe('Marie')
    const kid = ops.addChild(s.nodes, s.id, 'Hugo')
    expect(otherParentOf(kid.nodes, kid.id)).toBe(s.id)
    expect(otherParentOf(kid.nodes, 'Luc')).toBe('Marie')
    // a sibling has the same two parents
    const sib = ops.addSibling(kid.nodes, kid.id, 'Inès')
    expect(otherParentOf(sib.nodes, sib.id)).toBe(s.id)
    ok(m, { ...docOf(m), nodes: sib.nodes })
  })
  it('removing a spouse never removes the children', () => {
    const m = family()
    const s = ops.addSpouse(m.nodes, 'Jean', 'Rose')
    const r = ops.removeNodes({ ...docOf(m), nodes: s.nodes }, ['Marie'])!.doc
    expect(names(r, offspringOf(r.nodes, 'Jean'))).toEqual(['Paul', 'Luc'])
    expect(otherParentOf(r.nodes, 'Paul')).toBeNull() // unknown — not silently given to Rose
    ok(m, r)
  })
  it('adds parents above the oldest generation, and the missing parent of a child', () => {
    const m = family()
    const up = ops.addParent(docOf(m), 'Jean', 'Louis')!
    expect(up.doc.rootId).toBe(up.id)
    expect(up.doc.nodes.Jean!.parentId).toBe(up.id)
    ok(m, up.doc)
    // Jean now has one known parent: the other one becomes Louis' spouse
    const other = ops.addParent(up.doc, 'Jean', 'Berthe')!
    expect(names(other.doc, spousesOf(other.doc.nodes, up.id))).toEqual(['Berthe'])
    expect(otherParentOf(other.doc.nodes, 'Jean')).toBe(other.id)
    expect(ops.addParent(other.doc, 'Jean')).toBeNull() // both known
    expect(ops.addParent(docOf(m), 'Anne')).toBeNull() // the family of a spouse is not in this tree
    ok(m, other.doc)
  })
  it('moves a couple as one, and drops on a spouse as a child of the couple', () => {
    const m = family()
    const moved = ops.moveNodes(docOf(m), ['Anne'], { parentId: 'Luc' })!
    expect(moved.nodes.Paul!.parentId).toBe('Luc')
    expect(spousesOf(moved.nodes, 'Paul')).toEqual(['Anne'])
    ok(m, moved)
    const under = ops.moveNodes(docOf(m), ['Luc'], { parentId: 'Anne' })!
    expect(under.nodes.Luc!.parentId).toBe('Paul')
    expect(otherParentOf(under.nodes, 'Luc')).toBe('Anne')
    ok(m, under)
    expect(ops.moveNodes(docOf(m), ['Marie'], { parentId: 'Luc' })).toBeNull() // would move the root
  })
  it('re-orders, indents and collapses children only', () => {
    const m = family()
    expect(offspringOf(ops.reorder(docOf(m), 'Paul', 1)!.nodes, 'Jean')).toEqual(['Luc', 'Paul'])
    expect(ops.reorder(docOf(m), 'Paul', -1)).toBeNull() // not before the spouse
    expect(ops.reorder(docOf(m), 'Marie', 1)).toBeNull()
    expect(ops.indentNode(docOf(m), 'Paul')).toBeNull()
    expect(ops.duplicateNodes(docOf(m), ['Marie'])).toBeNull()
    expect(ops.setCollapsed(m.nodes, ['Luc'], true).Luc!.collapsed).toBeUndefined()
  })
  it('copies, pastes and duplicates families with their marriages', () => {
    const m = family()
    const nodes = ops.setPerson(ops.addSpouse(m.nodes, 'Paul', 'Eva').nodes, 'Anne', { maidenName: 'Roux' })
    const d = { ...docOf(m), nodes }
    const r = pasteClip(d, extractClip(d, ['Paul'])!, { parentId: 'Marie' })!
    const copy = r.ids[0]!
    const [anne] = spousesOf(r.doc.nodes, copy)
    expect(r.doc.nodes[anne!]).toMatchObject({ text: 'Anne', relation: 'spouse', person: { maidenName: 'Roux' } })
    for (const k of offspringOf(r.doc.nodes, copy)) expect(otherParentOf(r.doc.nodes, k)).toBe(anne)
    expect(otherParentOf(r.doc.nodes, copy)).toBe('Marie')
    ok(m, r.doc)
    const dup = ops.duplicateNodes(d, ['Paul'])!
    ok(m, dup.doc)
    const c = cloneMap({ ...m, nodes })
    expect(checkInvariants(c)).toEqual([])
  })
})

describe('family layout', () => {
  const overlaps = (m: MindMap, d?: Doc) => {
    const l = layoutOf(m, d)
    const its = l.order.map((i) => l.items[i]!)
    return its.flatMap((a, i) => its.slice(i + 1).filter((b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h).map((b) => `${a.id}×${b.id}`))
  }
  it('puts each generation on its own row and couples side by side', () => {
    const l = layoutOf(family())
    const { Jean, Marie, Paul, Anne, Luc, Léa, Tom } = l.items as Record<string, (typeof l.items)[string]>
    expect(Marie!.y).toBe(Jean!.y)
    expect(Marie!.x).toBeGreaterThan(Jean!.x + Jean!.w)
    expect(new Set([Paul!.y, Anne!.y, Luc!.y]).size).toBe(1)
    expect(Léa!.y).toBe(Tom!.y)
    expect(Paul!.y).toBeGreaterThan(Jean!.y + Jean!.h)
    expect(overlaps(family())).toEqual([])
  })
  it('levels the boxes of a generation when one person has more details', () => {
    const m = family()
    const nodes = ops.setPerson(m.nodes, 'Marie', { maidenName: 'Martin', birthYear: 1923, birthPlace: 'Lyon', deathYear: 1998, deathPlace: 'Paris' })
    const l = layoutOf(m, { ...docOf(m), nodes })
    expect(l.items.Marie!.details).toHaveLength(3)
    expect(l.items.Jean!.h).toBe(l.items.Marie!.h)
    expect(l.items.Jean!.h).toBeGreaterThan(layoutOf(m).items.Jean!.h)
  })
  it('hangs the children from the middle of the marriage line of their own parents', () => {
    const m = family()
    const s = ops.addSpouse(m.nodes, 'Jean', 'Rose')
    const k = ops.addChild(s.nodes, s.id, 'Hugo')
    const d = { ...docOf(m), nodes: k.nodes }
    const l = layoutOf(m, d)
    const at = (id: string) => l.items.Jean!.x + l.items[id]!.descent!.dx
    // the first spouse is on the left, the second on the right
    expect(at('Paul')).toBeCloseTo((l.items.Marie!.x + l.items.Marie!.w + l.items.Jean!.x) / 2)
    expect(at(k.id)).toBeCloseTo((l.items.Jean!.x + l.items.Jean!.w + l.items[s.id]!.x) / 2)
    expect(l.items.Paul!.descent!.bus).not.toBe(l.items[k.id]!.descent!.bus)
    expect(overlaps(m, d)).toEqual([])
    expect(computeEdges(l)).toHaveLength(l.order.length - 1)
  })
  it('collapsing hides the descendants but keeps the spouse', () => {
    const m = family()
    const nodes = ops.setCollapsed(m.nodes, ['Jean'], true)
    const l = layoutOf(m, { ...docOf(m), nodes })
    expect(l.order).toEqual(['Jean', 'Marie'])
    expect(l.items.Jean).toMatchObject({ collapsed: true, descendants: 5 })
  })
  it('never overlaps on a wide tree with remarriages', () => {
    const m = family()
    let nodes = m.nodes
    for (const p of ['Jean', 'Paul', 'Luc', 'Léa', 'Tom'])
      for (let i = 0; i < 3; i++) {
        const s = ops.addSpouse(nodes, p, `S${i} ${p}`)
        nodes = s.nodes
        for (let c = 0; c <= i; c++) nodes = ops.addChild(nodes, s.id, `Child ${c} of S${i} ${p}`).nodes
      }
    const d = { ...docOf(m), nodes }
    ok(m, d)
    expect(overlaps(m, d)).toEqual([])
  })
  it('dropping on a spouse targets the couple', () => {
    const m = family()
    const l = layoutOf(m)
    const a = l.items.Anne!
    const drop = computeDrop({ layout: l, nodes: m.nodes, rootId: m.rootId, dragged: ['Luc'], point: { x: a.x + a.w / 2, y: a.y + a.h / 2 }, mapLayout: 'family', allowFree: false })
    expect(drop).toMatchObject({ kind: 'child', parentId: 'Paul', coParentId: 'Anne' })
  })
})

describe('family trees as data', () => {
  it('survive a JSON export and import', () => {
    const m = family()
    m.nodes = ops.setPerson(m.nodes, 'Marie', { maidenName: 'Martin', birthYear: 1923, birthPlace: 'Lyon' })
    const res = parseJsonImport(toJson(m))
    if (res.kind !== 'maps') throw new Error('import failed')
    const back = res.maps[0]!.map
    expect(back.layout).toBe('family')
    expect(back.nodes).toEqual(m.nodes)
  })
  it('are written with their details in text formats', () => {
    const m = family()
    m.nodes = ops.setPerson(m.nodes, 'Marie', { maidenName: 'Martin', birthYear: 1923, birthPlace: 'Lyon' })
    expect(toMarkdown(m)).toContain('- ⚭ Marie (née Martin · ° 1923, Lyon)')
  })
  it('are repaired when the file is inconsistent', () => {
    const r = parseMap({
      schemaVersion: 2, layout: 'family', rootId: 'a',
      nodes: {
        a: { text: 'A', children: ['s', 'k'], relation: 'spouse', person: { birthYear: 'soon', deathYear: 1900.5, birthPlace: 3 } },
        s: { text: 'S', parentId: 'a', relation: 'spouse', children: ['x'] },
        x: { text: 'X', parentId: 's', children: [] },
        k: { text: 'K', parentId: 'a', children: [], coParentId: 'nobody' },
      },
    })
    if (!r.ok) throw new Error('parse failed')
    expect(checkInvariants(r.value)).toEqual([])
    expect(r.value.nodes.a!.relation).toBeUndefined()
    expect(r.value.nodes.a!.person).toBeUndefined()
    expect(r.value.nodes.x).toMatchObject({ parentId: 'a', coParentId: 's' })
  })
  it('the template is a sound family tree', () => {
    const m = instantiateTemplate(getTemplate('family')!)
    expect(m.layout).toBe('family')
    expect(checkInvariants(m)).toEqual([])
  })
  it('ordinary maps are unaffected: no spouse, no other parent', () => {
    const m = makeMap(t('Root', [t('A'), t('B')]))
    const r = ops.addChild(m.nodes, 'A', 'A1')
    expect(r.nodes[r.id]).not.toHaveProperty('coParentId')
    expect(ops.moveNodes(docOf(m), ['A'], { parentId: 'B' })!.nodes.A).not.toHaveProperty('coParentId')
  })
})
