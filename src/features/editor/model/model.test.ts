import { describe, expect, it } from 'vitest'
import { bigMap, makeMap, t } from '@/test/factory'
import { SCHEMA_VERSION } from '@/types'
import { docOf, createEmptyMap, cloneMap, depthOf, descendantsOf, floatingIds, topLevelIds } from '@/utils/tree'
import { checkInvariants, migrateRaw, parseMap, sanitizeUrl } from './normalize'
import * as ops from './operations'
import { extractClip, parseOutlineText, pasteClip, resolvePaste, rememberClip } from './clipboard'
import { createHistory, current, jump, pushEntry, redo, undo, canRedo, canUndo, dropCurrent } from './history'

const sample = () =>
  makeMap(t('Root', [t('A', [t('A1'), t('A2', [t('A2a')])]), t('B', [t('B1')]), t('C')]))
const ok = (m: Parameters<typeof checkInvariants>[0]) => expect(checkInvariants(m)).toEqual([])

describe('data model', () => {
  it('creates a versioned empty map with a central topic', () => {
    const m = createEmptyMap({ title: 'Hello' })
    expect(m.schemaVersion).toBe(SCHEMA_VERSION)
    expect(m.nodes[m.rootId]!.parentId).toBeNull()
    expect(m.nodes[m.rootId]!.text).toBe('Hello')
    expect(m.connections).toEqual([])
    ok(m)
  })

  it('migrates a step-1 (v1) record and keeps all of its data', () => {
    const v1 = {
      id: 'm1',
      title: 'Old',
      folderId: 'f',
      favorite: true,
      trashedAt: null,
      createdAt: 10,
      updatedAt: 20,
      themeId: 'ocean',
      layout: 'right',
      rootId: 'r',
      nodes: {
        r: { id: 'r', parentId: null, text: 'Root', children: ['a'] },
        a: { id: 'a', parentId: 'r', text: 'A', children: [], collapsed: true, branchColor: '#ff0000', style: { fill: '#00ff00', bold: true }, icon: { kind: 'emoji', value: '🚀' } },
      },
    }
    const res = parseMap(v1)
    expect(res.ok).toBe(true)
    if (!res.ok) return
    const m = res.value
    expect(m.schemaVersion).toBe(SCHEMA_VERSION)
    expect(m.title).toBe('Old')
    expect(m.favorite).toBe(true)
    expect(m.themeId).toBe('ocean')
    expect(m.layout).toBe('right')
    expect(m.nodes.a).toMatchObject({ order: 0, layoutMode: 'auto', collapsed: true, branchColor: '#ff0000', style: { fill: '#00ff00', bold: true }, icon: { kind: 'emoji', value: '🚀' } })
    expect(m.connections).toEqual([])
    expect(m.boundaries).toEqual([])
    ok(m)
  })

  it('refuses data written by a newer version instead of corrupting it', () => {
    const r = parseMap({ schemaVersion: SCHEMA_VERSION + 1, nodes: { a: { id: 'a', text: 'x' } } })
    expect(r.ok).toBe(false)
    expect(() => migrateRaw({ schemaVersion: 99 })).toThrow(/newer version/)
  })

  it('rejects garbage', () => {
    expect(parseMap(null).ok).toBe(false)
    expect(parseMap({}).ok).toBe(false)
    expect(parseMap({ nodes: {} }).ok).toBe(false)
    expect(parseMap('nope').ok).toBe(false)
  })

  it('repairs dangling children, duplicate claims, orphans and cycles', () => {
    const raw = {
      schemaVersion: 2,
      rootId: 'r',
      nodes: {
        r: { id: 'r', parentId: null, text: 'R', children: ['a', 'ghost', 'a', 'b'] },
        a: { id: 'a', parentId: 'r', text: 'A', children: ['b'] }, // b claimed twice
        b: { id: 'b', parentId: 'a', text: 'B', children: [] },
        x: { id: 'x', parentId: 'y', text: 'X', children: ['y'] }, // cycle x <-> y
        y: { id: 'y', parentId: 'x', text: 'Y', children: ['x'] },
        o: { id: 'o', parentId: 'missing', text: 'Orphan', children: [] },
      },
    }
    const r = parseMap(raw)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    ok(r.value)
    expect(r.warnings.length).toBeGreaterThan(0)
    // nothing was lost
    expect(Object.keys(r.value.nodes).sort()).toEqual(['a', 'b', 'o', 'r', 'x', 'y'])
    // the cycle and the orphan are now floating topics
    expect(floatingIds(r.value.nodes, 'r').sort()).toEqual(expect.arrayContaining(['o']))
  })

  it('drops invalid colours, urls, enums and connections', () => {
    const r = parseMap({
      schemaVersion: 2,
      rootId: 'r',
      themeId: 'nope',
      layout: 'weird',
      nodes: {
        r: { id: 'r', parentId: null, text: 'R', children: [], style: { fill: 'url(javascript:alert(1))', color: '#ABC', shape: 'star' }, link: 'javascript:alert(1)' },
      },
      connections: [{ id: 'c', fromId: 'r', toId: 'r' }, { id: 'd', fromId: 'r', toId: 'zzz' }],
    })
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.value.themeId).toBe('classic')
    expect(r.value.layout).toBe('map')
    expect(r.value.nodes.r!.style).toEqual({ color: '#ABC' })
    expect(r.value.nodes.r!.link).toBeUndefined()
    expect(r.value.connections).toEqual([])
  })

  it('sanitises links: http(s) and mailto only', () => {
    expect(sanitizeUrl('example.com')).toBe('https://example.com/')
    expect(sanitizeUrl('http://a.org/x?y=1')).toBe('http://a.org/x?y=1')
    expect(sanitizeUrl('me@site.com')).toBe('mailto:me@site.com')
    expect(sanitizeUrl('javascript:alert(1)')).toBeUndefined()
    expect(sanitizeUrl('data:text/html,hi')).toBeUndefined()
    expect(sanitizeUrl('')).toBeUndefined()
  })

  it('preserves extension data and the reserved image fields through a round trip', () => {
    const m = createEmptyMap({ title: 'x' })
    m.ext = { future: { a: 1 } }
    m.nodes[m.rootId] = { ...m.nodes[m.rootId]!, ext: { k: 'v' }, media: [{ assetId: 'img1' }] }
    const r = parseMap(JSON.parse(JSON.stringify(m)))
    expect(r.ok && r.value.ext).toEqual({ future: { a: 1 } })
    expect(r.ok && r.value.nodes[m.rootId]!.ext).toEqual({ k: 'v' })
    expect(r.ok && r.value.nodes[m.rootId]!.media).toEqual([{ assetId: 'img1' }])
  })

  it('clones a map with fresh ids and remapped connections', () => {
    const m = sample()
    m.connections = [{ id: 'c1', fromId: 'A1', toId: 'B1' }]
    m.boundaries = [{ id: 'b1', nodeIds: ['A'] }]
    const copy = cloneMap(m)
    expect(copy.id).not.toBe(m.id)
    expect(Object.keys(copy.nodes).some((k) => k in m.nodes)).toBe(false)
    expect(copy.connections).toHaveLength(1)
    expect(copy.nodes[copy.connections[0]!.fromId]).toBeDefined()
    expect(copy.nodes[copy.boundaries[0]!.nodeIds[0]!]).toBeDefined()
    ok(copy)
  })
})

describe('node operations', () => {
  it('adds children at any depth without a depth limit', () => {
    let m = makeMap(t('Root'))
    let parent = m.rootId
    for (let i = 0; i < 300; i++) {
      const r = ops.addChild(m.nodes, parent, `L${i}`)
      m = { ...m, nodes: r.nodes }
      parent = r.id
    }
    expect(depthOf(m.nodes, parent)).toBe(300)
    ok(m)
  })

  it('adds siblings before and after, keeping order consistent', () => {
    const m = sample()
    const after = ops.addSibling(m.nodes, 'A', 'after-A')
    const before = ops.addSibling(after.nodes, 'A', 'before-A', 'before')
    expect(before.nodes.Root!.children.map((c) => before.nodes[c]!.text)).toEqual(['before-A', 'A', 'after-A', 'B', 'C'])
    ok({ ...m, nodes: before.nodes })
  })

  it('never removes the central topic', () => {
    const m = sample()
    expect(ops.removeNodes(docOf(m), ['Root'])).toBeNull()
    const r = ops.removeNodes(docOf(m), ['Root', 'B'])!
    expect(r.doc.nodes.Root).toBeDefined()
    expect(r.doc.nodes.B).toBeUndefined()
    expect(r.doc.nodes.B1).toBeUndefined()
  })

  it('removes subtrees, nested selections, and cleans connections and boundaries', () => {
    const m = sample()
    m.connections = [{ id: 'c1', fromId: 'A2a', toId: 'C' }, { id: 'c2', fromId: 'B', toId: 'C' }]
    m.boundaries = [{ id: 'b1', nodeIds: ['A', 'B'] }, { id: 'b2', nodeIds: ['A2'] }]
    const r = ops.removeNodes(docOf(m), ['A', 'A2'])!
    expect(Object.keys(r.doc.nodes).sort()).toEqual(['B', 'B1', 'C', 'Root'])
    expect(r.doc.connections.map((c) => c.id)).toEqual(['c2'])
    expect(r.doc.boundaries).toEqual([{ id: 'b1', nodeIds: ['B'] }])
    expect(r.next).toBe('B')
    ok({ ...m, ...r.doc })
  })

  it('duplicates a branch with fresh ids right after the original', () => {
    const m = sample()
    const r = ops.duplicateNodes(docOf(m), ['A'])!
    const kids = r.doc.nodes.Root!.children
    expect(kids).toHaveLength(4)
    expect(kids[1]).toBe(r.ids[0])
    expect(descendantsOf(r.doc.nodes, r.ids[0]!)).toHaveLength(3)
    expect(r.doc.nodes[r.ids[0]!]!.text).toBe('A')
    ok({ ...m, ...r.doc })
  })

  it('moves a branch with all of its descendants', () => {
    const m = sample()
    const r = ops.moveNodes(docOf(m), ['A'], { parentId: 'C' })!
    expect(r.nodes.C!.children).toEqual(['A'])
    expect(r.nodes.A!.parentId).toBe('C')
    expect(descendantsOf(r.nodes, 'A').sort()).toEqual(['A1', 'A2', 'A2a'])
    expect(r.nodes.Root!.children).toEqual(['B', 'C'])
    ok({ ...m, ...r })
  })

  it('refuses circular moves and moving the central topic', () => {
    const m = sample()
    expect(ops.moveNodes(docOf(m), ['A'], { parentId: 'A' })).toBeNull()
    expect(ops.moveNodes(docOf(m), ['A'], { parentId: 'A2a' })).toBeNull()
    expect(ops.moveNodes(docOf(m), ['Root'], { parentId: 'A' })).toBeNull()
    expect(ops.canMoveUnder(m.nodes, m.rootId, ['A2'], 'A')).toBe(true)
  })

  it('reorders siblings by drop index', () => {
    const m = sample()
    const r = ops.moveNodes(docOf(m), ['C'], { parentId: 'Root', index: 0 })!
    expect(r.nodes.Root!.children).toEqual(['C', 'A', 'B'])
    const r2 = ops.moveNodes(docOf(m), ['A'], { parentId: 'Root', index: 2 })!
    expect(r2.nodes.Root!.children).toEqual(['B', 'C', 'A'])
    ok({ ...m, ...r2 })
  })

  it('moves several selected topics at once, in order', () => {
    const m = sample()
    const r = ops.moveNodes(docOf(m), ['B', 'C'], { parentId: 'A', index: 0 })!
    expect(r.nodes.A!.children).toEqual(['B', 'C', 'A1', 'A2'])
    ok({ ...m, ...r })
  })

  it('indents and outdents', () => {
    const m = sample()
    const ind = ops.indentNode(docOf(m), 'B')!
    expect(ind.nodes.A!.children.at(-1)).toBe('B')
    const out = ops.outdentNode(ind, 'B')!
    expect(out.nodes.Root!.children).toEqual(['A', 'B', 'C'])
    expect(ops.indentNode(docOf(m), 'A')).toBeNull() // first child cannot be indented
    expect(ops.outdentNode(docOf(m), 'A')).toBeNull() // already first level
  })

  it('creates floating topics, detaches and re-attaches them', () => {
    const m = sample()
    const f = ops.addFloating(docOf(m), { x: 400, y: 100 }, 'Idea')
    expect(f.nodes[f.id]).toMatchObject({ parentId: null, layoutMode: 'manual', position: { x: 400, y: 100 } })
    const withF = { ...docOf(m), nodes: f.nodes }
    ok({ ...m, ...withF })
    const detached = ops.detachToFloating(withF, 'A', { x: -300, y: 0 })!
    expect(detached.nodes.A!.parentId).toBeNull()
    expect(detached.nodes.Root!.children).toEqual(['B', 'C'])
    expect(floatingIds(detached.nodes, 'Root')).toHaveLength(2)
    ok({ ...m, ...detached })
    const attached = ops.moveNodes(detached, [f.id], { parentId: 'C' })!
    expect(attached.nodes[f.id]!.parentId).toBe('C')
    expect(attached.nodes[f.id]!.position).toBeUndefined()
    ok({ ...m, ...attached })
  })

  it('handles style, icon, notes and links', () => {
    const m = sample()
    let nodes = ops.patchStyle(m.nodes, ['A', 'B'], { fill: '#112233', line: { width: 4, dash: 'dashed' } })
    expect(nodes.A!.style).toEqual({ fill: '#112233', line: { width: 4, dash: 'dashed' } })
    nodes = ops.patchStyle(nodes, ['A'], { fill: undefined, line: null })
    expect(nodes.A!.style).toBeUndefined()
    expect(m.nodes.A!.style).toBeUndefined() // input untouched
    nodes = ops.setNotes(nodes, 'A', 'hello')
    expect(nodes.A!.notes).toBe('hello')
    expect(ops.setNotes(nodes, 'A', '  ').A!.notes).toBeUndefined()
    expect(ops.setLink(nodes, 'A', 'javascript:alert(1)')).toBeNull()
    expect(ops.setLink(nodes, 'A', 'example.com')!.A!.link).toBe('https://example.com/')
    expect(ops.setIcon(nodes, ['A'], { kind: 'emoji', value: '🔥' }).A!.icon).toEqual({ kind: 'emoji', value: '🔥' })
  })

  it('collapses, expands and shows levels', () => {
    const m = sample()
    const lvl1 = ops.showLevels(docOf(m), 1)
    expect(lvl1.Root!.collapsed).toBeFalsy()
    expect(lvl1.A!.collapsed).toBe(true)
    const all = ops.showLevels({ ...docOf(m), nodes: lvl1 }, Infinity)
    expect(all.A!.collapsed).toBeFalsy()
    expect(ops.revealNode(lvl1, 'A2a').A!.collapsed).toBe(false)
  })

  it('keeps manual positions in the data when the layout changes', () => {
    const m = sample()
    const positions = { A: { x: 10, y: 20 }, B: { x: 30, y: 40 } }
    let nodes = ops.applyMapLayout(docOf(m), 'manual', positions)
    expect(nodes.A).toMatchObject({ layoutMode: 'manual', position: { x: 10, y: 20 } })
    nodes = ops.applyMapLayout({ ...docOf(m), nodes }, 'right')
    expect(nodes.A!.layoutMode).toBe('auto')
    expect(nodes.A!.position).toEqual({ x: 10, y: 20 }) // not lost
    nodes = ops.applyMapLayout({ ...docOf(m), nodes }, 'manual', { A: { x: 999, y: 999 } })
    expect(nodes.A!.position).toEqual({ x: 10, y: 20 }) // restored, not overwritten
  })

  it('translates a manually placed branch rigidly', () => {
    const m = sample()
    const nodes = ops.setPositions(m.nodes, { A: { x: 0, y: 0 }, A1: { x: 50, y: 10 } })
    const moved = ops.translatePositions(nodes, ['A'], 5, -5)
    expect(moved.A!.position).toEqual({ x: 5, y: -5 })
    expect(moved.A1!.position).toEqual({ x: 55, y: 5 })
    expect(moved.B!.position).toBeUndefined()
  })
})

describe('connections and boundaries', () => {
  it('creates cross connections independent of the hierarchy, without duplicates or self links', () => {
    const m = sample()
    const r = ops.addConnection(docOf(m), 'A1', 'B1')!
    expect(r.doc.connections).toHaveLength(1)
    expect(ops.addConnection(r.doc, 'B1', 'A1')).toBeNull() // same pair
    expect(ops.addConnection(r.doc, 'A1', 'A1')).toBeNull()
    expect(ops.addConnection(r.doc, 'A1', 'nope')).toBeNull()
    const upd = ops.updateConnection(r.doc, r.id, { label: 'relates to', style: { dash: 'dashed', arrow: 'end' }, bend: { x: 10, y: 20 } })
    expect(upd.connections[0]).toMatchObject({ label: 'relates to', style: { dash: 'dashed', arrow: 'end' }, bend: { x: 10, y: 20 } })
    expect(ops.removeConnection(upd, r.id).connections).toEqual([])
  })

  it('creates one boundary around the top-most selected branches', () => {
    const m = sample()
    const r = ops.addBoundary(docOf(m), ['A', 'A1', 'B'])!
    expect(r.doc.boundaries[0]!.nodeIds.sort()).toEqual(['A', 'B'])
    expect(ops.addBoundary(r.doc, ['B', 'A'])).toBeNull() // same set
    expect(ops.removeBoundary(r.doc, r.id).boundaries).toEqual([])
  })
})

describe('clipboard', () => {
  it('copies and pastes a branch with styles, notes and internal connections', () => {
    const m = sample()
    m.nodes = ops.patchStyle(ops.setNotes(m.nodes, 'A1', 'note'), ['A'], { fill: '#123456' })
    m.connections = [{ id: 'c', fromId: 'A1', toId: 'A2a' }, { id: 'x', fromId: 'A1', toId: 'C' }]
    const clip = extractClip(docOf(m), ['A'])!
    expect(clip.connections).toHaveLength(1) // only the internal one
    const r = pasteClip(docOf(m), clip, { parentId: 'C' })!
    const copy = r.doc.nodes[r.ids[0]!]!
    expect(copy.text).toBe('A')
    expect(copy.style).toEqual({ fill: '#123456' })
    expect(descendantsOf(r.doc.nodes, copy.id)).toHaveLength(3)
    expect(Object.values(r.doc.nodes).filter((n) => n.text === 'A1')).toHaveLength(2)
    expect(Object.values(r.doc.nodes).find((n) => n.parentId === copy.id && n.text === 'A1')!.notes).toBe('note')
    expect(r.doc.connections).toHaveLength(3)
    ok({ ...m, ...r.doc })
  })

  it('cut = copy + delete, and paste can recreate it elsewhere (undoable data stays valid)', () => {
    const m = sample()
    const clip = extractClip(docOf(m), ['B'])!
    const removed = ops.removeNodes(docOf(m), ['B'])!
    const pasted = pasteClip(removed.doc, clip, { parentId: 'A', index: 0 })!
    expect(pasted.doc.nodes.A!.children[0]).toBe(pasted.ids[0])
    ok({ ...m, ...pasted.doc })
  })

  it('pastes as floating topics when there is no target parent', () => {
    const m = sample()
    const r = pasteClip(docOf(m), extractClip(docOf(m), ['C'])!, { position: { x: 50, y: 60 } })!
    expect(r.doc.nodes[r.ids[0]!]).toMatchObject({ parentId: null, layoutMode: 'manual', position: { x: 50, y: 60 } })
    ok({ ...m, ...r.doc })
  })

  it('creates topics from indented / bulleted plain text', () => {
    const p = parseOutlineText('- Fruit\n  - Apple\n  - Pear\n    * Conference\n- Veg\n\n1. Rice')!
    expect(p.roots.map((r) => r.data.text)).toEqual(['Fruit', 'Veg', 'Rice'])
    expect(p.roots[0]!.children.map((c) => c.data.text)).toEqual(['Apple', 'Pear'])
    expect(p.roots[0]!.children[1]!.children[0]!.data.text).toBe('Conference')
    expect(parseOutlineText('   \n')).toBeNull()
  })

  it('resolves a paste to the remembered rich payload when the text matches', () => {
    const m = sample()
    m.nodes = ops.patchStyle(m.nodes, ['A'], { fill: '#abcdef' })
    const clip = extractClip(docOf(m), ['A'])!
    const text = rememberClip(clip)
    expect(resolvePaste(text)).toBe(clip)
    expect(resolvePaste('something else')!.roots[0]!.data.text).toBe('something else')
  })
})

describe('history', () => {
  it('records, undoes and redoes', () => {
    let h = createHistory('s0', 'Opened', 0)
    h = pushEntry(h, 'a', 's1', { now: 10 })
    h = pushEntry(h, 'b', 's2', { now: 20 })
    expect(current(h)).toBe('s2')
    h = undo(h)
    expect(current(h)).toBe('s1')
    expect(canRedo(h)).toBe(true)
    h = redo(h)
    expect(current(h)).toBe('s2')
    h = undo(undo(undo(h)))
    expect(current(h)).toBe('s0')
    expect(canUndo(h)).toBe(false)
  })

  it('discards the redo branch when a new change is made after undo', () => {
    let h = createHistory('s0', 'o', 0)
    h = pushEntry(h, 'a', 's1', { now: 1 })
    h = pushEntry(h, 'b', 's2', { now: 2 })
    h = undo(h)
    h = pushEntry(h, 'c', 's3', { now: 3 })
    expect(h.entries.map((e) => e.snap)).toEqual(['s0', 's1', 's3'])
    expect(canRedo(h)).toBe(false)
  })

  it('merges continuous operations that share a key (typing, dragging, steppers)', () => {
    let h = createHistory('s0', 'o', 0)
    for (let i = 1; i <= 200; i++) h = pushEntry(h, 'Move', `s${i}`, { key: 'move:a', now: i * 10 })
    expect(h.entries).toHaveLength(2) // the opening state + ONE merged step
    expect(current(h)).toBe('s200')
    expect(current(undo(h))).toBe('s0')
  })

  it('starts a new entry when the key changes or the pause is long', () => {
    let h = createHistory('s0', 'o', 0)
    h = pushEntry(h, 'size', 's1', { key: 'size', now: 100 })
    h = pushEntry(h, 'size', 's2', { key: 'size', now: 200 })
    h = pushEntry(h, 'color', 's3', { key: 'color', now: 300 })
    h = pushEntry(h, 'color', 's4', { key: 'color', now: 300 + 5000 })
    expect(h.entries.map((e) => e.snap)).toEqual(['s0', 's2', 's3', 's4'])
  })

  it('caps the number of entries', () => {
    let h = createHistory(0, 'o', 0)
    for (let i = 1; i <= 50; i++) h = pushEntry(h, 'x', i, { now: i * 10_000, limit: 10 })
    expect(h.entries).toHaveLength(10)
    expect(current(h)).toBe(50)
    expect(h.cursor).toBe(9)
  })

  it('jumps and drops', () => {
    let h = createHistory('s0', 'o', 0)
    h = pushEntry(h, 'a', 's1', { now: 1 })
    h = pushEntry(h, 'b', 's2', { now: 2 })
    expect(current(jump(h, 0))).toBe('s0')
    expect(current(dropCurrent(h))).toBe('s1')
  })
})

describe('tree helpers', () => {
  it('dedupes nested selections', () => {
    const m = sample()
    expect(topLevelIds(m.nodes, ['A', 'A1', 'B', 'A2a']).sort()).toEqual(['A', 'B'])
  })
  it('stays valid on a thousand topics', () => {
    const m = bigMap(1000)
    ok(m)
  })
})
