import { expect, test } from '@playwright/test'
import { buildTree, centerOf, childTexts, drag, editorState, findByText, newBlankMap, nodeCount, openMap, parentTextOf, topic, waitSaved } from './helpers'

const MOD = 'Control'

test.describe('Editor — building and editing a map', () => {
  test('creates the central topic, children, siblings and several levels with the keyboard', async ({ page }) => {
    await newBlankMap(page)
    await page.locator('.mm-node').first().dblclick()
    await page.keyboard.press('Control+a')
    await page.keyboard.type('Plan')
    await page.keyboard.press('Enter')
    await expect(topic(page, 'Plan')).toBeVisible()

    await page.keyboard.press('Tab') // child of "Plan"
    await page.keyboard.type('Alpha')
    await page.keyboard.press('Enter') // commit
    await page.keyboard.press('Enter') // sibling
    await page.keyboard.type('Beta')
    await page.keyboard.press('Enter')
    await page.keyboard.press('Tab') // child of Beta
    await page.keyboard.type('Beta 1')
    await page.keyboard.press('Enter')
    await page.keyboard.press('Tab') // third level
    await page.keyboard.type('Deep')
    await page.keyboard.press('Enter')

    expect(await parentTextOf(page, 'Alpha')).toBe('Plan')
    expect(await parentTextOf(page, 'Beta')).toBe('Plan')
    expect(await parentTextOf(page, 'Beta 1')).toBe('Beta')
    expect(await parentTextOf(page, 'Deep')).toBe('Beta 1')
    expect(await childTexts(page, 'Plan')).toEqual(['Alpha', 'Beta'])
    expect(await nodeCount(page)).toBe(5)
  })

  test('Shift+Enter adds a sibling above, and inserts a line break while editing', async ({ page }) => {
    await newBlankMap(page)
    await buildTree(page, ['Root', ['B']])
    await topic(page, 'B').click()
    await page.keyboard.press('Shift+Enter')
    await page.keyboard.type('A')
    await page.keyboard.press('Enter')
    expect(await childTexts(page, 'Root')).toEqual(['A', 'B'])

    await topic(page, 'B').dblclick()
    await page.keyboard.press('Control+a')
    await page.keyboard.type('line one')
    await page.keyboard.press('Shift+Enter')
    await page.keyboard.type('line two')
    await page.keyboard.press('Enter')
    expect((await findByText(page, 'line one\nline two'))?.text).toBe('line one\nline two')
  })

  test('edits a topic in place (double-click, F2) and cancels with Escape', async ({ page }) => {
    await newBlankMap(page)
    await buildTree(page, ['Root', ['Old name']])
    await topic(page, 'Old name').dblclick()
    await page.keyboard.press('Control+a')
    await page.keyboard.type('New name')
    await page.keyboard.press('Enter')
    expect(await findByText(page, 'New name')).not.toBeNull()
    await topic(page, 'New name').click()
    await page.keyboard.press('F2')
    await page.keyboard.press('Control+a')
    await page.keyboard.type('Discarded')
    await page.keyboard.press('Escape')
    expect(await findByText(page, 'Discarded')).toBeNull()
    expect(await findByText(page, 'New name')).not.toBeNull()
  })

  test('deletes topics and whole sub-trees, but never the central topic', async ({ page }) => {
    await newBlankMap(page)
    await buildTree(page, ['Root', ['Keep'], ['Drop', ['Child 1'], ['Child 2', ['Grandchild']]]])
    expect(await nodeCount(page)).toBe(6)
    await topic(page, 'Drop').click()
    await page.keyboard.press('Delete')
    expect(await nodeCount(page)).toBe(2)
    expect(await findByText(page, 'Grandchild')).toBeNull()
    // the central topic is protected
    await topic(page, 'Root').click()
    await page.keyboard.press('Delete')
    await page.keyboard.press('Backspace')
    expect(await findByText(page, 'Root')).not.toBeNull()
    expect(await nodeCount(page)).toBe(2)
  })

  test('duplicates a branch with Ctrl+D, with all descendants', async ({ page }) => {
    await newBlankMap(page)
    await buildTree(page, ['Root', ['Branch', ['Leaf 1'], ['Leaf 2']]])
    await topic(page, 'Branch').click()
    await page.keyboard.press(`${MOD}+d`)
    expect(await nodeCount(page)).toBe(7)
    const kids = await childTexts(page, 'Root')
    expect(kids).toEqual(['Branch', 'Branch'])
  })

  test('copy / paste and cut / paste of branches (also across parents)', async ({ page }) => {
    await newBlankMap(page)
    await buildTree(page, ['Root', ['Source', ['S1'], ['S2']], ['Target']])
    await topic(page, 'Source').click()
    await page.keyboard.press(`${MOD}+c`)
    await topic(page, 'Target').click()
    await page.keyboard.press(`${MOD}+v`)
    expect(await childTexts(page, 'Target')).toEqual(['Source'])
    expect(await nodeCount(page)).toBe(8) // Root, Source+2, Target, pasted Source+2

    // cut moves the original
    const before = await nodeCount(page)
    await page.locator('.mm-node').filter({ hasText: /^S1$/ }).first().click()
    await page.keyboard.press(`${MOD}+x`)
    expect(await nodeCount(page)).toBe(before - 1)
    await topic(page, 'Root').click()
    await page.keyboard.press(`${MOD}+v`)
    expect(await nodeCount(page)).toBe(before)
    expect((await childTexts(page, 'Root')).includes('S1')).toBe(true)
  })

  test('pastes plain text as topics', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await newBlankMap(page)
    await page.evaluate(() => navigator.clipboard.writeText('- Fruit\n  - Apple\n  - Pear\n- Veg'))
    await topic(page, 'E2E map').click()
    await page.keyboard.press(`${MOD}+v`)
    expect(await childTexts(page, 'E2E map')).toEqual(['Fruit', 'Veg'])
    expect(await childTexts(page, 'Fruit')).toEqual(['Apple', 'Pear'])
  })

  test('selects several topics (Shift+click, Ctrl+A, rectangle) and acts on all of them', async ({ page }) => {
    await newBlankMap(page)
    await buildTree(page, ['Root', ['A'], ['B'], ['C']])
    await topic(page, 'A').click()
    await topic(page, 'B').click({ modifiers: ['Shift'] })
    expect((await editorState(page)).selectedIds).toHaveLength(2)
    await page.keyboard.press('Delete')
    expect(await findByText(page, 'A')).toBeNull()
    expect(await findByText(page, 'B')).toBeNull()
    expect(await findByText(page, 'C')).not.toBeNull()
    await page.keyboard.press(`${MOD}+z`)
    expect(await findByText(page, 'A')).not.toBeNull()

    await page.keyboard.press(`${MOD}+a`)
    expect((await editorState(page)).selectedIds).toHaveLength(4)

    // rectangle selection (Shift + drag on the background)
    await page.keyboard.press('Escape')
    const canvas = (await page.getByTestId('canvas').boundingBox())!
    await drag(page, { x: canvas.x + 30, y: canvas.y + 120 }, { x: canvas.x + canvas.width - 30, y: canvas.y + canvas.height - 60 }, { modifiers: ['Shift'] })
    expect((await editorState(page)).selectedIds.length).toBeGreaterThanOrEqual(4)
  })

  test('collapses and expands a branch with Space and with the badge', async ({ page }) => {
    await newBlankMap(page)
    await buildTree(page, ['Root', ['Branch', ['X'], ['Y']]])
    expect(await nodeCount(page)).toBe(4)
    await topic(page, 'Branch').click()
    await page.keyboard.press('Space')
    await expect(page.locator('.mm-node')).toHaveCount(2)
    await expect(page.getByRole('button', { name: /Expand 2 hidden topics/ })).toBeVisible()
    await page.getByRole('button', { name: /Expand 2 hidden topics/ }).click()
    await expect(page.locator('.mm-node')).toHaveCount(4)
  })

  test('navigates with the arrow keys across the hierarchy', async ({ page }) => {
    await newBlankMap(page)
    await buildTree(page, ['Root', ['A', ['A1'], ['A2']], ['B']])
    await topic(page, 'Root').click()
    await page.keyboard.press('Home')
    const sel = async () => {
      const s = await editorState(page)
      return s.selectedId ? s.map.nodes[s.selectedId]!.text : null
    }
    expect(await sel()).toBe('Root')
    await page.keyboard.press('ArrowRight')
    expect(['A', 'B']).toContain(await sel())
    await topic(page, 'A').click()
    await page.keyboard.press('ArrowRight')
    expect(['A1', 'A2']).toContain(await sel())
    await page.keyboard.press('ArrowLeft')
    expect(await sel()).toBe('A')
  })

  test('applies bold and italic from the keyboard, also while editing', async ({ page }) => {
    await newBlankMap(page)
    await buildTree(page, ['Root', ['Parent', ['Styled']]])
    await topic(page, 'Styled').click()
    await page.keyboard.press(`${MOD}+b`)
    await page.keyboard.press(`${MOD}+i`)
    let n = await findByText(page, 'Styled')
    expect(n?.style).toMatchObject({ bold: true, italic: true })
    await topic(page, 'Styled').dblclick()
    await page.keyboard.press(`${MOD}+b`) // while editing: toggles bold back
    await page.keyboard.press('Enter')
    n = await findByText(page, 'Styled')
    expect(n?.style).toMatchObject({ bold: false })
  })

  test('shortcuts never fire while typing text', async ({ page }) => {
    await newBlankMap(page)
    await buildTree(page, ['Root', ['Typing']])
    await topic(page, 'Typing').dblclick()
    await page.keyboard.press('Control+a')
    // keys that are shortcuts outside of editing must be plain characters here
    await page.keyboard.type('+-0')
    await page.keyboard.press('Space')
    await page.keyboard.type('x')
    await page.keyboard.press('Enter')
    expect(await findByText(page, '+-0 x')).not.toBeNull()
    expect((await editorState(page)).camera.k).toBeLessThanOrEqual(1.3)
  })
})

test.describe('Editor — history', () => {
  test('undo / redo with Ctrl+Z, Ctrl+Y and Ctrl+Shift+Z across creation, edit, move, style and delete', async ({ page }) => {
    await newBlankMap(page)
    await buildTree(page, ['Root', ['A'], ['B']])
    const st = () => page.evaluate(() => (window as unknown as { __editor: { getState: () => { history: { cursor: number; entries: unknown[] } } } }).__editor.getState().history.cursor)
    const base = await st()
    await topic(page, 'A').click()
    await page.keyboard.press('Tab')
    await page.keyboard.type('A1')
    await page.keyboard.press('Enter')
    await page.keyboard.press('Control+b')
    await page.evaluate(() => (window as unknown as { __editor: { getState: () => { dropNodes: (ids: string[], d: unknown) => void; map: { nodes: Record<string, { id: string; text: string }> } } } }).__editor.getState().dropNodes([Object.values((window as unknown as { __editor: { getState: () => { map: { nodes: Record<string, { id: string; text: string }> } } } }).__editor.getState().map.nodes).find((n) => n.text === 'A1')!.id], { kind: 'child', parentId: Object.values((window as unknown as { __editor: { getState: () => { map: { nodes: Record<string, { id: string; text: string }> } } } }).__editor.getState().map.nodes).find((n) => n.text === 'B')!.id }))
    expect(await parentTextOf(page, 'A1')).toBe('B')
    await topic(page, 'B').click()
    await page.keyboard.press('Delete')
    expect(await findByText(page, 'B')).toBeNull()

    await page.keyboard.press('Control+z') // delete
    expect(await findByText(page, 'B')).not.toBeNull()
    await page.keyboard.press('Control+z') // move
    expect(await parentTextOf(page, 'A1')).toBe('A')
    await page.keyboard.press('Control+z') // style
    expect((await findByText(page, 'A1'))?.style?.bold).toBeUndefined()
    await page.keyboard.press('Control+z') // add + text (one step)
    expect(await findByText(page, 'A1')).toBeNull()
    expect(await st()).toBe(base)

    await page.keyboard.press('Control+y')
    expect(await findByText(page, 'A1')).not.toBeNull()
    await page.keyboard.press('Control+Shift+z')
    expect((await findByText(page, 'A1'))?.style?.bold).toBe(true)
    await page.keyboard.press('Control+y')
    await page.keyboard.press('Control+y')
    expect(await findByText(page, 'B')).toBeNull()
  })

  test('groups continuous operations (typing, stepping a font size) into a single history step', async ({ page }) => {
    await newBlankMap(page)
    await buildTree(page, ['Root', ['Size']])
    const len = () => page.evaluate(() => (window as unknown as { __editor: { getState: () => { history: { entries: unknown[] } } } }).__editor.getState().history.entries.length)
    await topic(page, 'Size').click()
    const before = await len()
    await page.evaluate(() => {
      const s = (window as unknown as { __editor: { getState: () => { updateStyle: (p: unknown) => void } } }).__editor.getState()
      for (let size = 14; size <= 40; size += 2) s.updateStyle({ fontSize: size })
    })
    expect(await len()).toBe(before + 1)
    const n = await findByText(page, 'Size')
    expect(n?.style?.fontSize).toBe(40)
    await page.keyboard.press('Control+z')
    expect((await findByText(page, 'Size'))?.style?.fontSize).toBeUndefined()
  })

  test('history menu lists the steps and jumps back to one of them', async ({ page }) => {
    await newBlankMap(page)
    await buildTree(page, ['Root', ['One']])
    await topic(page, 'One').click()
    await page.keyboard.press('Enter')
    await page.keyboard.type('Two')
    await page.keyboard.press('Enter')
    await page.getByRole('button', { name: 'History' }).click()
    await expect(page.getByRole('listbox', { name: 'Map history' })).toBeVisible()
    await page.getByRole('option', { name: /Opened map/ }).click()
    expect(await findByText(page, 'One')).toBeNull()
  })
})

test.describe('Editor — persistence', () => {
  test('saves automatically (with a visible status) and restores everything after a reload', async ({ page }) => {
    const id = await newBlankMap(page, 'Persisted')
    await buildTree(page, ['Root', ['Alpha', ['Alpha 1']], ['Beta']])
    await topic(page, 'Alpha 1').click()
    await page.keyboard.press('Control+b')
    await topic(page, 'Beta').click()
    await page.evaluate(() => (window as unknown as { __editor: { getState: () => { setTheme: (t: string) => void; setLayout: (l: string) => void } } }).__editor.getState().setTheme('ocean'))
    await page.keyboard.press('Space') // Beta has no children: no-op
    await topic(page, 'Alpha').click()
    await page.keyboard.press('Space') // collapse Alpha
    await expect(page.getByTestId('save-status')).toHaveAttribute('data-status', /dirty|saving|saved/)
    await waitSaved(page)
    await page.reload()
    await openMap(page, id)
    const s = await editorState(page)
    expect(s.map.themeId).toBe('ocean')
    const alpha = Object.values(s.map.nodes).find((n) => n.text === 'Alpha')!
    expect(alpha.collapsed).toBe(true)
    expect(Object.values(s.map.nodes).find((n) => n.text === 'Alpha 1')!.style).toMatchObject({ bold: true })
    expect(Object.values(s.map.nodes).some((n) => n.text === 'Alpha 1')).toBe(true)
    await expect(page.locator('.mm-node', { hasText: 'Alpha 1' })).toHaveCount(0) // still collapsed on screen
  })

  test('restores the last viewport (pan and zoom) when the map is reopened', async ({ page }) => {
    const id = await newBlankMap(page)
    await buildTree(page, ['Root', ['A'], ['B'], ['C']])
    const canvas = (await page.getByTestId('canvas').boundingBox())!
    await drag(page, { x: canvas.x + 300, y: canvas.y + 500 }, { x: canvas.x + 180, y: canvas.y + 430 })
    await page.keyboard.press('+')
    await page.keyboard.press('+')
    await page.waitForTimeout(1500) // viewport writes are debounced
    const before = (await editorState(page)).camera
    await page.reload()
    await openMap(page, id)
    const after = (await editorState(page)).camera
    expect(after.k).toBeCloseTo(before.k, 2)
    expect(after.x).toBeCloseTo(before.x, 0)
    expect(after.y).toBeCloseTo(before.y, 0)
  })

  test('opens a step-1 (data format 1) map and migrates it on the fly', async ({ page }) => {
    await page.goto('/maps')
    await page.waitForFunction(() => !!(window as unknown as { __db?: unknown }).__db)
    await page.evaluate(async () => {
      const db = (window as unknown as { __db: { maps: { put: (m: unknown) => Promise<void> } } }).__db
      await db.maps.put({
        id: 'legacy-v1', title: 'Legacy v1', folderId: null, favorite: false, trashedAt: null, createdAt: 1, updatedAt: 2, themeId: 'sunset', layout: 'right', rootId: 'r',
        nodes: { r: { id: 'r', parentId: null, text: 'Legacy root', children: ['a'] }, a: { id: 'a', parentId: 'r', text: 'Legacy child', children: [] } },
      })
    })
    await openMap(page, 'legacy-v1')
    const s = await editorState(page)
    expect(s.map.themeId).toBe('sunset')
    expect(Object.keys(s.map.nodes)).toHaveLength(2)
    await topic(page, 'Legacy child').click()
    await page.keyboard.press('Tab')
    await page.keyboard.type('Added in v2')
    await page.keyboard.press('Enter')
    await waitSaved(page)
    const stored = await page.evaluate(async () => (window as unknown as { __db: { maps: { get: (id: string) => Promise<{ schemaVersion: number; nodes: Record<string, { order: number }> }> } } }).__db.maps.get('legacy-v1'))
    expect(stored.schemaVersion).toBe(2)
  })
})

test.describe('Editor — canvas', () => {
  test('zooms with the mouse wheel around the pointer and with +, -, 0', async ({ page }) => {
    await newBlankMap(page)
    await buildTree(page, ['Root', ['A'], ['B'], ['C']])
    const canvas = (await page.getByTestId('canvas').boundingBox())!
    const px = canvas.x + 400
    const py = canvas.y + 350
    const world = async () => {
      const c = (await editorState(page)).camera
      return { x: (px - canvas.x - c.x) / c.k, y: (py - canvas.y - c.y) / c.k, k: c.k }
    }
    const w0 = await world()
    await page.mouse.move(px, py)
    await page.mouse.wheel(0, -300)
    await page.waitForTimeout(150)
    const w1 = await world()
    expect(w1.k).toBeGreaterThan(w0.k)
    // the world point under the pointer stays under the pointer: zoom is centred on it
    expect(w1.x).toBeCloseTo(w0.x, 0)
    expect(w1.y).toBeCloseTo(w0.y, 0)
    await page.keyboard.press('0')
    await page.waitForTimeout(400)
    expect((await editorState(page)).camera.k).toBeCloseTo(1, 2)
    await page.keyboard.press('+')
    await page.waitForTimeout(400)
    expect((await editorState(page)).camera.k).toBeCloseTo(1.2, 2)
    await page.keyboard.press('-')
    await page.keyboard.press('-')
    await page.waitForTimeout(400)
    expect((await editorState(page)).camera.k).toBeCloseTo(1 / 1.2, 2)
  })

  test('pans freely beyond the window, recenters and fits to the screen', async ({ page }) => {
    await newBlankMap(page)
    await buildTree(page, ['Root', ['A'], ['B']])
    const canvas = (await page.getByTestId('canvas').boundingBox())!
    const before = (await editorState(page)).camera
    await drag(page, { x: canvas.x + 200, y: canvas.y + 600 }, { x: canvas.x + 900, y: canvas.y + 200 })
    await drag(page, { x: canvas.x + 200, y: canvas.y + 600 }, { x: canvas.x + 1100, y: canvas.y + 150 })
    const moved = (await editorState(page)).camera
    expect(Math.abs(moved.x - before.x)).toBeGreaterThan(1000) // far outside the original window
    await page.getByRole('button', { name: 'Center on central topic' }).click()
    await page.waitForTimeout(450)
    const r = (await centerOf(topic(page, 'Root'))).x
    expect(Math.abs(r - (canvas.x + canvas.width / 2))).toBeLessThan(6)
    await page.getByRole('button', { name: 'Fit to screen' }).click()
    await page.waitForTimeout(450)
    const box = (await topic(page, 'Root').boundingBox())!
    expect(box.x).toBeGreaterThan(0)
    expect(box.x + box.width).toBeLessThan(canvas.width)
  })
})
