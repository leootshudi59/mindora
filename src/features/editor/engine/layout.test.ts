import { describe, expect, it } from 'vitest'
import { bigMap, makeMap, t } from '@/test/factory'
import type { MindMap, MindMapLayout } from '@/types'
import * as ops from '../model/operations'
import { docOf } from '@/utils/tree'
import { computeLayout, type LayoutItem, type LayoutResult } from './layout'
import { computeBoundaries, computeConnection, computeEdges, bendFromHandle, rectEdgePoint } from './paths'

const run = (m: MindMap, layout: MindMapLayout = m.layout) => computeLayout({ nodes: m.nodes, rootId: m.rootId, layout, themeId: m.themeId })

const overlaps = (a: LayoutItem, b: LayoutItem) => a.x < b.x + b.w - 0.01 && b.x < a.x + a.w - 0.01 && a.y < b.y + b.h - 0.01 && b.y < a.y + a.h - 0.01
function overlapping(l: LayoutResult): Array<[string, string]> {
  const out: Array<[string, string]> = []
  const ids = l.order
  for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) if (overlaps(l.items[ids[i]!]!, l.items[ids[j]!]!)) out.push([ids[i]!, ids[j]!])
  return out
}

const sample = () => makeMap(t('Root', [t('Alpha', [t('A1', [t('A1a'), t('A1b')]), t('A2')]), t('Beta', [t('B1'), t('B2'), t('B3')]), t('Gamma'), t('Delta', [t('D1')]), t('Epsilon with a much longer label that wraps over several lines in the topic')]))
const LAYOUTS: MindMapLayout[] = ['map', 'right', 'left', 'org', 'list', 'manual']

describe('layout engine', () => {
  for (const layout of LAYOUTS) {
    it(`${layout}: places every visible topic, with no overlap`, () => {
      const m = sample()
      const l = run(m, layout)
      expect(l.order).toHaveLength(Object.keys(m.nodes).length)
      expect(overlapping(l)).toEqual([])
    })
  }

  it('is deterministic', () => {
    const m = sample()
    expect(run(m, 'map')).toEqual(run(m, 'map'))
  })

  it('map: balances the branches on both sides of the central topic', () => {
    const l = run(sample(), 'map')
    const root = l.items.Root!
    const sides = l.order.filter((id) => l.items[id]!.depth === 1).map((id) => l.items[id]!.side)
    expect(sides).toContain('left')
    expect(sides).toContain('right')
    for (const id of l.order) {
      const it = l.items[id]!
      if (it.depth >= 1 && it.side === 'right') expect(it.x).toBeGreaterThan(root.x)
      if (it.depth >= 1 && it.side === 'left') expect(it.x + it.w).toBeLessThan(root.x + root.w)
    }
  })

  it('map: honours an explicit side', () => {
    let m = sample()
    m = { ...m, nodes: ops.patchNode(ops.patchNode(m.nodes, 'Alpha', { side: 'left' }), 'Beta', { side: 'left' }) }
    const l = run(m, 'map')
    expect(l.items.Alpha!.side).toBe('left')
    expect(l.items.Beta!.side).toBe('left')
    expect(overlapping(l)).toEqual([])
  })

  it('right / left: all branches grow in one direction', () => {
    const r = run(sample(), 'right')
    const l = run(sample(), 'left')
    for (const id of r.order) if (id !== 'Root') expect(r.items[id]!.x).toBeGreaterThan(r.items.Root!.x)
    for (const id of l.order) if (id !== 'Root') expect(l.items[id]!.x).toBeLessThan(l.items.Root!.x)
  })

  it('org: children sit below their parent, centred on it', () => {
    const l = run(sample(), 'org')
    for (const id of l.order) {
      const it = l.items[id]!
      if (it.parentId) expect(it.y).toBeGreaterThan(l.items[it.parentId]!.y + l.items[it.parentId]!.h - 1)
    }
    const kids = ['Alpha', 'Beta', 'Gamma', 'Delta', 'Epsilon with a much longer label that wraps over several lines in the topic'].map((k) => l.items[k]!)
    const mid = (kids[0]!.x + kids[0]!.w / 2 + kids.at(-1)!.x + kids.at(-1)!.w / 2) / 2
    expect(Math.abs(l.items.Root!.x + l.items.Root!.w / 2 - mid)).toBeLessThan(1)
  })

  it('list: children are stacked under the parent and indented', () => {
    const l = run(sample(), 'list')
    const a = l.items.Alpha!
    expect(a.x).toBeGreaterThan(l.items.Root!.x)
    expect(a.y).toBeGreaterThan(l.items.Root!.y + l.items.Root!.h - 1)
    expect(l.items.A1!.x).toBeGreaterThan(a.x)
    expect(l.items.A1!.y).toBeGreaterThan(a.y)
  })

  it('uses the real size of topics: long text makes a taller topic and a taller band', () => {
    const l = run(sample(), 'right')
    const long = l.items['Epsilon with a much longer label that wraps over several lines in the topic']!
    expect(long.lines.length).toBeGreaterThan(1)
    expect(long.h).toBeGreaterThan(l.items.Gamma!.h)
  })

  it('collapsed branches are hidden and do not take any room', () => {
    const open = sample()
    const closed = { ...open, nodes: ops.setCollapsed(open.nodes, ['Alpha', 'Beta'], true) }
    const lo = run(open, 'right')
    const lc = run(closed, 'right')
    expect(lc.items.A1).toBeUndefined()
    expect(lc.items.Alpha!.collapsed).toBe(true)
    expect(lc.items.Alpha!.descendants).toBe(4)
    expect(lc.bounds.maxY - lc.bounds.minY).toBeLessThan(lo.bounds.maxY - lo.bounds.minY)
    expect(computeEdges(lc).find((e) => e.id === 'A1')).toBeUndefined()
  })

  it('applies a layout to a single branch only', () => {
    let m = sample()
    m = { ...m, nodes: ops.setBranchLayout(m.nodes, 'Alpha', 'org') }
    const l = run(m, 'right')
    expect(l.items.Alpha!.dir).toBe('down')
    expect(l.items.A1!.y).toBeGreaterThan(l.items.Alpha!.y)
    expect(l.items.B1!.x).toBeGreaterThan(l.items.Beta!.x) // other branches untouched
    expect(overlapping(l)).toEqual([])
    // the override is data: it can be removed again without loss
    const back = ops.setBranchLayout(m.nodes, 'Alpha', undefined)
    expect(back.Alpha!.layout).toBeUndefined()
    expect(run({ ...m, nodes: back }, 'right')).toEqual(run(sample(), 'right'))
  })

  it('places floating topics at their position, laid out as independent trees', () => {
    const m = sample()
    const f = ops.addFloating(docOf(m), { x: 900, y: -300 }, 'Float')
    const withChild = ops.addChild(f.nodes, f.id, 'Child')
    const l = run({ ...m, nodes: withChild.nodes }, 'map')
    expect(l.items[f.id]).toMatchObject({ x: 900, y: -300, floating: true, depth: 1 })
    expect(l.items[withChild.id]!.x).toBeGreaterThan(900)
    expect(l.items[withChild.id]!.depth).toBe(2)
  })

  it('manual layout: positioned topics keep their place, the others follow their parent', () => {
    let m = sample()
    m = { ...m, nodes: ops.setPositions(m.nodes, { Alpha: { x: 500, y: 400 } }) }
    const l = run(m, 'manual')
    expect(l.items.Alpha).toMatchObject({ x: 500, y: 400 })
    // A1 has no position: it moved rigidly with Alpha
    const auto = run({ ...m, nodes: ops.patchNode(m.nodes, 'Alpha', { position: undefined }) }, 'manual')
    expect(l.items.A1!.x - l.items.Alpha!.x).toBeCloseTo(auto.items.A1!.x - auto.items.Alpha!.x, 5)
    expect(l.items.A1!.y - l.items.Alpha!.y).toBeCloseTo(auto.items.A1!.y - auto.items.Alpha!.y, 5)
    // positions are ignored (but kept) in an automatic layout
    const auto2 = run({ ...m, nodes: ops.applyMapLayout(docOf(m), 'right') }, 'right')
    expect(auto2.items.Alpha!.x).not.toBe(500)
    expect(m.nodes.Alpha!.position).toEqual({ x: 500, y: 400 })
  })

  it('switching layouts never changes the data', () => {
    const m = sample()
    const snapshot = JSON.stringify(m.nodes)
    for (const layout of LAYOUTS) run(m, layout)
    expect(JSON.stringify(m.nodes)).toBe(snapshot)
  })

  it('has no depth limit', () => {
    let m = makeMap(t('Root'))
    let p = m.rootId
    for (let i = 0; i < 120; i++) {
      const r = ops.addChild(m.nodes, p, `L${i}`)
      m = { ...m, nodes: r.nodes }
      p = r.id
    }
    for (const layout of ['map', 'right', 'org', 'list'] as const) {
      const l = run(m, layout)
      expect(l.order).toHaveLength(121)
      expect(overlapping(l)).toEqual([])
    }
  })

  it('stays free of overlaps on large random trees', () => {
    for (const layout of ['map', 'right', 'org', 'list'] as const) {
      const l = run(bigMap(200, { layout, branching: 3 }), layout)
      expect(overlapping(l)).toEqual([])
    }
  })

  it('computes a layout of 1000 topics quickly', () => {
    const m = bigMap(1000)
    const t0 = performance.now()
    const l = run(m, 'map')
    const ms = performance.now() - t0
    expect(l.order).toHaveLength(1000)
    expect(ms).toBeLessThan(400)
  })
})

describe('connections rendering', () => {
  it('draws one edge per visible parent/child pair, in the colour of the branch', () => {
    const l = run(sample(), 'map')
    const edges = computeEdges(l)
    expect(edges).toHaveLength(l.order.length - 1)
    const alpha = edges.find((e) => e.id === 'Alpha')!
    expect(alpha.color).toBe(l.items.Alpha!.style.branchColor)
    expect(alpha.filled).toBe(true) // root → main branches are tapered
    expect(edges.find((e) => e.id === 'A1a')!.filled).toBe(false)
  })

  it('follows a custom line style: colour, width, shape and dash', () => {
    let m = sample()
    m = { ...m, nodes: ops.patchStyle(m.nodes, ['A1'], { line: { color: '#ff0000', width: 6, dash: 'dashed', shape: 'elbow' } }) }
    const e = computeEdges(run(m, 'right')).find((x) => x.id === 'A1')!
    expect(e.color).toBe('#ff0000')
    expect(e.strokeWidth).toBeGreaterThanOrEqual(5)
    expect(e.dasharray).toBeTruthy()
    expect(e.filled).toBe(false)
    expect(e.d).toContain('Q') // rounded elbow
  })

  it('recomputes edges when a topic moves', () => {
    const m = sample()
    const before = computeEdges(run(m, 'right')).find((e) => e.id === 'A1')!.d
    const moved = { ...m, nodes: ops.setBranchColor(ops.patchNode(m.nodes, 'Gamma', { text: 'Gamma gets a much longer text so the layout shifts' }), ['Alpha'], '#123456') }
    const after = computeEdges(run(moved, 'right')).find((e) => e.id === 'A1')!
    expect(after.d).not.toBe(before)
    expect(after.color).toBe('#123456')
  })

  it('creates cross connections between any two topics, anchored on their borders', () => {
    const l = run(sample(), 'map')
    const c = computeConnection({ id: 'c', fromId: 'A1a', toId: 'B3', style: { arrow: 'end' } }, l.items.A1a!, l.items.B3!)
    expect(c.d.startsWith('M')).toBe(true)
    expect(c.arrows).toHaveLength(1)
    const a = l.items.A1a!
    const onBorder = (p: { x: number; y: number }, r: LayoutItem) => p.x >= r.x - 10 && p.x <= r.x + r.w + 10 && p.y >= r.y - 10 && p.y <= r.y + r.h + 10
    expect(onBorder(c.start, a)).toBe(true)
    expect(onBorder(c.end, l.items.B3!)).toBe(true)
    // the handle sits on the curve and dragging it back reproduces the curve
    const bend = bendFromHandle(a, l.items.B3!, c.start, c.end, { x: c.mid.x + 30, y: c.mid.y - 40 })
    const bent = computeConnection({ id: 'c', fromId: 'A1a', toId: 'B3', style: { arrow: 'none' }, bend }, a, l.items.B3!)
    expect(Math.hypot(bent.mid.x - (c.mid.x + 30), bent.mid.y - (c.mid.y - 40))).toBeLessThan(6)
  })

  it('computes the edge point of a rect', () => {
    const p = rectEdgePoint({ x: 0, y: 0, w: 100, h: 40 }, { x: 300, y: 20 }, 0)
    expect(p.x).toBeCloseTo(100)
    expect(p.y).toBeCloseTo(20)
  })

  it('frames a branch with its visible descendants only', () => {
    const m = sample()
    const open = computeBoundaries([{ id: 'b', nodeIds: ['Alpha'] }], run(m, 'right'), (id) => m.nodes[id]!.children)
    const closedMap = { ...m, nodes: ops.setCollapsed(m.nodes, ['Alpha'], true) }
    const closed = computeBoundaries([{ id: 'b', nodeIds: ['Alpha'] }], run(closedMap, 'right'), (id) => closedMap.nodes[id]!.children)
    expect(open[0]!.rect.w).toBeGreaterThan(closed[0]!.rect.w)
    expect(open[0]!.rect.h).toBeGreaterThan(closed[0]!.rect.h)
  })
})
