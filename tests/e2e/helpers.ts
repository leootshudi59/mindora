import { expect, type Locator, type Page } from '@playwright/test'

/** Declared for the dev-only test handles exposed by src/main.tsx. */
export interface EditorHandle {
  getState: () => {
    map: {
      id: string
      title: string
      layout: string
      themeId: string
      rootId: string
      nodes: Record<string, { id: string; text: string; parentId: string | null; children: string[]; collapsed?: boolean; side?: string; position?: { x: number; y: number }; notes?: string; link?: string; style?: Record<string, unknown>; layout?: string; icon?: unknown; layoutMode: string }>
      connections: Array<{ id: string; fromId: string; toId: string; label?: string; style?: Record<string, unknown> }>
      boundaries: Array<{ id: string; nodeIds: string[]; label?: string }>
    }
    selectedIds: string[]
    selectedId: string | null
    camera: { x: number; y: number; k: number }
    history: { entries: unknown[]; cursor: number }
    status: string
  }
}

export const DEMO = '/map/demo-product-launch'

/** Opens a map and waits until the editor is ready and fonts are loaded. */
export async function openMap(page: Page, id = 'demo-product-launch') {
  await page.goto(`/map/${id}`)
  await expect(page.getByTestId('canvas')).toBeVisible()
  await page.waitForFunction(() => (window as unknown as { __editor: EditorHandle }).__editor.getState().status === 'ready')
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(450)
}

export const node = (page: Page, text: string | RegExp): Locator => page.locator('.mm-node', { hasText: text }).first()

/** Exact-text topic (avoids matching "Research" inside "Research notes"). */
export const topic = (page: Page, text: string): Locator => page.locator('.mm-node').filter({ has: page.locator('.mm-node__text', { hasText: new RegExp(`^${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`) }) }).first()

export const editorState = (page: Page) => page.evaluate(() => (window as unknown as { __editor: EditorHandle }).__editor.getState())

export async function nodeCount(page: Page): Promise<number> {
  return page.locator('.mm-node').count()
}

export const findByText = (page: Page, text: string) =>
  page.evaluate((t) => {
    const s = (window as unknown as { __editor: EditorHandle }).__editor.getState()
    return Object.values(s.map.nodes).find((n) => n.text === t) ?? null
  }, text)

export const parentTextOf = (page: Page, text: string) =>
  page.evaluate((t) => {
    const s = (window as unknown as { __editor: EditorHandle }).__editor.getState()
    const n = Object.values(s.map.nodes).find((x) => x.text === t)
    return n?.parentId ? s.map.nodes[n.parentId]!.text : null
  }, text)

export const childTexts = (page: Page, text: string) =>
  page.evaluate((t) => {
    const s = (window as unknown as { __editor: EditorHandle }).__editor.getState()
    const n = Object.values(s.map.nodes).find((x) => x.text === t)
    return n ? n.children.map((c) => s.map.nodes[c]!.text) : []
  }, text)

/** Mouse drag between two points with intermediate moves (the canvas needs real pointer movement). */
export async function drag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }, opts: { steps?: number; modifiers?: Array<'Shift' | 'Alt' | 'Control'> } = {}) {
  for (const m of opts.modifiers ?? []) await page.keyboard.down(m)
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(from.x + Math.sign(to.x - from.x) * 12, from.y + Math.sign(to.y - from.y) * 12, { steps: 3 })
  await page.mouse.move(to.x, to.y, { steps: opts.steps ?? 12 })
  await page.waitForTimeout(80)
  await page.mouse.up()
  for (const m of opts.modifiers ?? []) await page.keyboard.up(m)
  await page.waitForTimeout(450)
}

export async function centerOf(l: Locator) {
  const b = (await l.boundingBox())!
  return { x: b.x + b.width / 2, y: b.y + b.height / 2, box: b }
}

/** Waits for the autosave to reach IndexedDB. */
export async function waitSaved(page: Page) {
  await expect(page.getByTestId('save-status')).toHaveAttribute('data-status', 'saved', { timeout: 8000 })
}

/** Creates a library map through the real store (same code path as the UI), returning its id. */
export async function seedBigMap(page: Page, count: number, layout = 'map'): Promise<string> {
  await page.goto('/maps')
  await page.waitForFunction(() => !!(window as unknown as { __db?: unknown }).__db)
  return page.evaluate(
    async ({ count, layout }) => {
      const db = (window as unknown as { __db: { maps: { put: (m: unknown) => Promise<void> } } }).__db
      const nodes: Record<string, unknown> = {}
      const mk = (i: number, parentId: string | null, order: number) => ({ id: `n${i}`, parentId, order, text: i === 0 ? 'Central' : `Topic ${i} ${'lorem '.repeat(i % 4)}`.trim(), children: [] as string[], layoutMode: 'auto' })
      nodes.n0 = mk(0, null, 0)
      for (let i = 1; i < count; i++) {
        const parent = Math.floor((i - 1) / 4)
        const p = nodes[`n${parent}`] as { children: string[] }
        nodes[`n${i}`] = mk(i, `n${parent}`, p.children.length)
        p.children.push(`n${i}`)
      }
      const id = `big-${count}-${layout}`
      await db.maps.put({ schemaVersion: 2, id, title: `Big ${count}`, folderId: null, favorite: false, trashedAt: null, createdAt: Date.now(), updatedAt: Date.now(), themeId: 'classic', layout, rootId: 'n0', nodes, connections: [], boundaries: [] })
      return id
    },
    { count, layout },
  )
}

/** Creates an empty map through the library store and opens it in the editor. Returns its id. */
export async function newBlankMap(page: Page, title = 'E2E map'): Promise<string> {
  await page.goto('/maps')
  await page.waitForFunction(() => !!(window as unknown as { __library?: unknown }).__library)
  const id = await page.evaluate(async (t) => {
    const lib = (window as unknown as { __library: { getState: () => { load: () => Promise<void>; createMap: (i: { title: string; folderId: null }) => Promise<{ id: string }> } } }).__library
    await lib.getState().load()
    return (await lib.getState().createMap({ title: t, folderId: null })).id
  }, title)
  await openMap(page, id)
  return id
}

/** Builds a small tree through the store: returns nothing, topics are found by text afterwards. */
export async function buildTree(page: Page, tree: [string, ...Array<[string, ...unknown[]]>]) {
  await page.evaluate((spec) => {
    const st = (window as unknown as { __editor: { getState: () => Record<string, (...a: unknown[]) => unknown> & { map: { rootId: string; nodes: Record<string, { text: string }> } } } }).__editor
    const walk = (s: unknown[], parent: string | null) => {
      const [text, ...kids] = s as [string, ...unknown[][]]
      let id: string
      if (parent === null) {
        id = st.getState().map.rootId
        const cur = st.getState().map.nodes[id]!
        void cur
        st.getState().startEdit(id)
        st.getState().setDraft(text)
        st.getState().commitEdit()
      } else {
        st.getState().addChild(parent)
        id = (st.getState() as unknown as { selectedId: string }).selectedId
        st.getState().setDraft(text)
        st.getState().commitEdit()
      }
      for (const k of kids) walk(k, id)
    }
    walk(spec as unknown[], null)
  }, tree as unknown)
  await page.waitForTimeout(500)
}

export const key = (page: Page, combo: string) => page.keyboard.press(combo)
export const hasModifierKey = process.platform === 'darwin' ? 'Meta' : 'Control'
