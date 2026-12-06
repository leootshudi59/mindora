import { describe, expect, it } from 'vitest'
import { makeMap, t } from '@/test/factory'
import { computeLayout } from './layout'
import { computeDrop, type DropTarget } from './dnd'
import * as ops from '../model/operations'
import { docOf } from '@/utils/tree'
import type { MindMap, MindMapLayout } from '@/types'

const map = () => makeMap(t('Root', [t('A', [t('A1'), t('A2')]), t('B', [t('B1'), t('B2')]), t('C'), t('D')]))
const layoutOf = (m: MindMap, layout: MindMapLayout) => computeLayout({ nodes: m.nodes, rootId: m.rootId, layout, themeId: m.themeId })
const drop = (m: MindMap, layout: MindMapLayout, dragged: string[], point: { x: number; y: number }, allowFree = false) =>
  computeDrop({ layout: layoutOf(m, layout), nodes: m.nodes, rootId: m.rootId, dragged, point, mapLayout: layout, allowFree })
const center = (m: MindMap, layout: MindMapLayout, id: string) => {
  const it = layoutOf(m, layout).items[id]!
  return { x: it.x + it.w / 2, y: it.y + it.h / 2, it }
}
const asChild = (d: DropTarget | null) => (d && d.kind === 'child' ? d : null)

describe('drop targets', () => {
  it('dropping on the middle of a topic makes the branch its child', () => {
    const m = map()
    const c = center(m, 'right', 'C')
    const d = asChild(drop(m, 'right', ['A'], c))!
    expect(d.parentId).toBe('C')
    expect(d.index).toBeUndefined()
    expect(d.indicator).toEqual({ type: 'node', id: 'C' })
    const res = ops.moveNodes(docOf(m), ['A'], { parentId: d.parentId, index: d.index })!
    expect(res.nodes.C!.children).toEqual(['A'])
  })

  it('dropping on the upper / lower edge of a topic inserts it among its siblings', () => {
    const m = map()
    const { it } = center(m, 'right', 'C')
    const before = asChild(drop(m, 'right', ['A'], { x: it.x + it.w / 2, y: it.y + 1 }))!
    expect(before.parentId).toBe('Root')
    expect(ops.moveNodes(docOf(m), ['A'], { parentId: before.parentId, index: before.index })!.nodes.Root!.children).toEqual(['B', 'A', 'C', 'D'])
    const after = asChild(drop(m, 'right', ['A'], { x: it.x + it.w / 2, y: it.y + it.h - 1 }))!
    expect(ops.moveNodes(docOf(m), ['A'], { parentId: after.parentId, index: after.index })!.nodes.Root!.children).toEqual(['B', 'C', 'A', 'D'])
    expect(before.indicator.type).toBe('line')
  })

  it('never lets a branch be dropped into itself or its own descendants', () => {
    const m = map()
    const onSelf = drop(m, 'right', ['A'], center(m, 'right', 'A1'))
    // the nearest *allowed* target is used instead — never A or A1/A2
    const d = asChild(onSelf)
    if (d) expect(['A', 'A1', 'A2']).not.toContain(d.parentId)
    expect(ops.canMoveUnder(m.nodes, m.rootId, ['A'], 'A1')).toBe(false)
  })

  it('on the central topic of a Map picks the side from the pointer', () => {
    const m = map()
    const { it } = center(m, 'map', 'Root')
    expect(asChild(drop(m, 'map', ['C'], { x: it.x + 2, y: it.y + it.h / 2 }))!.side).toBe('left')
    expect(asChild(drop(m, 'map', ['C'], { x: it.x + it.w - 2, y: it.y + it.h / 2 }))!.side).toBe('right')
  })

  it('beyond the end of a topic = child, above / below = sibling', () => {
    const m = map()
    const { it } = center(m, 'right', 'C')
    const child = asChild(drop(m, 'right', ['A'], { x: it.x + it.w + 30, y: it.y + it.h / 2 }))!
    expect(child.parentId).toBe('C')
    const sib = asChild(drop(m, 'right', ['A'], { x: it.x + it.w / 2, y: it.y + it.h + 18 }))!
    expect(sib.parentId).toBe('Root')
  })

  it('org chart: siblings sit side by side', () => {
    const m = map()
    const { it } = center(m, 'org', 'C')
    const left = asChild(drop(m, 'org', ['A'], { x: it.x + 1, y: it.y + it.h / 2 }))!
    expect(left.parentId).toBe('Root')
    expect(left.indicator.type).toBe('line')
    if (left.indicator.type === 'line') expect(left.indicator.x1).toBe(left.indicator.x2) // vertical insertion bar
  })

  it('left of the central topic, "above" a topic means later in the logical order', () => {
    const m = makeMap(t('Root', [t('A'), t('B'), t('C'), t('D')]))
    const l = layoutOf(m, 'map')
    const leftIds = l.order.filter((id) => l.items[id]!.side === 'left')
    expect(leftIds.length).toBeGreaterThan(1)
    const target = l.items[leftIds[0]!]!
    const above = asChild(computeDrop({ layout: l, nodes: m.nodes, rootId: 'Root', dragged: ['A'], point: { x: target.x + target.w / 2, y: target.y + 1 }, mapLayout: 'map', allowFree: false }))!
    const kids = m.nodes.Root!.children.filter((c) => c !== 'A')
    expect(above.index).toBe(kids.indexOf(target.id) + 1)
    expect(above.side).toBe('left')
  })

  it('empty space is a free placement only when allowed', () => {
    const m = map()
    expect(drop(m, 'manual', ['A'], { x: 5000, y: 5000 }, true)).toEqual({ kind: 'free' })
    expect(drop(m, 'right', ['A'], { x: 5000, y: 5000 }, false)).toBeNull()
  })
})
