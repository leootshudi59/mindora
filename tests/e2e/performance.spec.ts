import { expect, test, type Page } from '@playwright/test'
import { openMap, seedBigMap } from './helpers'

/**
 * Interaction budget on large maps. The numbers are printed (see the README for a reference run) and
 * asserted against thresholds that leave room for slow CI machines: a regression shows up as a failure,
 * normal variation does not.
 */
interface Metrics {
  nodes: number
  openMs: number
  addChildMs: number
  typingMsPerKey: number
  panAvgMs: number
  panP95Ms: number
  dragAvgMs: number
  dragP95Ms: number
  collapseMs: number
}

async function measure(page: Page, count: number): Promise<Metrics> {
  const id = await seedBigMap(page, count)
  const t0 = Date.now()
  await openMap(page, id)
  const openMs = Date.now() - t0
  await page.waitForFunction((n) => document.querySelectorAll('.mm-node').length >= Math.min(n, 1), count)

  const result = await page.evaluate(async (n) => {
    type St = {
      map: { rootId: string; nodes: Record<string, { id: string; children: string[]; text: string }> }
      camera: { x: number; y: number; k: number }
      addChild: (id?: string) => void
      setDraft: (t: string) => void
      commitEdit: () => void
      startEdit: (id?: string) => void
      setCamera: (c: { x: number; y: number; k: number }, a?: boolean) => void
      setDrag: (d: unknown) => void
      toggleCollapse: (id?: string) => void
      select: (id: string | null) => void
      selectedId: string | null
    }
    const store = (window as unknown as { __editor: { getState: () => St } }).__editor
    const frame = () => new Promise<number>((r) => requestAnimationFrame(() => r(performance.now())))
    const stats = (xs: number[]) => {
      const s = [...xs].sort((a, b) => a - b)
      return { avg: xs.reduce((a, b) => a + b, 0) / xs.length, p95: s[Math.floor(s.length * 0.95)] ?? 0 }
    }
    await frame()

    // 1. adding a topic: from the store call to the next painted frame
    const parent = store.getState().map.nodes['n1']!.id
    let t = performance.now()
    store.getState().addChild(parent)
    await frame()
    await frame()
    const addChildMs = performance.now() - t

    // 2. typing in a topic: one draft update per key, painted
    const keys: number[] = []
    for (let i = 0; i < 25; i++) {
      t = performance.now()
      store.getState().setDraft('typing '.repeat(1 + (i % 6)) + i)
      await frame()
      keys.push(performance.now() - t)
    }
    store.getState().commitEdit()
    await frame()

    // 3. panning / zooming: a camera update every frame
    const pan: number[] = []
    let last = await frame()
    for (let i = 0; i < 90; i++) {
      const c = store.getState().camera
      store.getState().setCamera({ x: c.x + 7, y: c.y + 3, k: c.k * (i % 2 ? 1.004 : 0.996) }, false)
      const now = await frame()
      pan.push(now - last)
      last = now
    }

    // 4. dragging a branch: the drag preview moves every frame (the same state path as a real drag)
    const leaf = store.getState().map.nodes[`n${Math.max(2, Math.floor(n / 2))}`]!.id
    const drag: number[] = []
    last = await frame()
    for (let i = 0; i < 60; i++) {
      store.getState().setDrag({ ids: [leaf], dx: i * 4, dy: i * 2, drop: null })
      const now = await frame()
      drag.push(now - last)
      last = now
    }
    store.getState().setDrag(null)
    await frame()

    // 5. collapsing a big branch
    t = performance.now()
    store.getState().toggleCollapse('n1')
    await frame()
    await frame()
    const collapseMs = performance.now() - t

    return { addChildMs, typing: stats(keys).avg, pan: stats(pan), drag: stats(drag), collapseMs }
  }, count)

  return { nodes: count, openMs, addChildMs: result.addChildMs, typingMsPerKey: result.typing, panAvgMs: result.pan.avg, panP95Ms: result.pan.p95, dragAvgMs: result.drag.avg, dragP95Ms: result.drag.p95, collapseMs: result.collapseMs }
}

const rows: Metrics[] = []
test.describe.configure({ mode: 'serial' })

for (const count of [100, 500, 1000]) {
  test(`stays fluid with ${count} topics`, async ({ page }) => {
    test.setTimeout(120_000)
    const m = await measure(page, count)
    rows.push(m)
    const f = (v: number) => v.toFixed(1).padStart(7)
    console.log(`PERF ${String(count).padStart(4)} topics | open ${f(m.openMs)} ms | add ${f(m.addChildMs)} ms | key ${f(m.typingMsPerKey)} ms | pan avg ${f(m.panAvgMs)} p95 ${f(m.panP95Ms)} ms | drag avg ${f(m.dragAvgMs)} p95 ${f(m.dragP95Ms)} ms | collapse ${f(m.collapseMs)} ms`)
    expect(m.openMs).toBeLessThan(8000)
    expect(m.addChildMs).toBeLessThan(count >= 1000 ? 600 : 300)
    expect(m.typingMsPerKey).toBeLessThan(count >= 1000 ? 120 : 60)
    expect(m.panP95Ms).toBeLessThan(count >= 1000 ? 80 : 50)
    expect(m.dragP95Ms).toBeLessThan(count >= 1000 ? 120 : 70)
    expect(m.collapseMs).toBeLessThan(800)
  })
}
