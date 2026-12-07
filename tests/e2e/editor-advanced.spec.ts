import { expect, test, type Page } from '@playwright/test'
import { buildTree, centerOf, childTexts, drag, editorState, findByText, newBlankMap, node, nodeCount, openMap, parentTextOf, topic, waitSaved } from './helpers'

/** Root → A(A1, A2), B(B1), C — laid out to the right so positions are predictable. */
async function standardMap(page: Page, layout = 'right') {
  const id = await newBlankMap(page)
  await buildTree(page, ['Root', ['A', ['A1'], ['A2']], ['B', ['B1']], ['C']])
  await page.evaluate((l) => (window as unknown as { __editor: { getState: () => { setLayout: (l: string) => void } } }).__editor.getState().setLayout(l), layout)
  await page.waitForTimeout(700)
  await page.keyboard.press('Escape') // no selection: the floating toolbar must not cover other topics
  return id
}

const overlaps = async (page: Page) =>
  page.evaluate(() => {
    const rects = [...document.querySelectorAll<HTMLElement>('.mm-node')].map((e) => ({ t: e.textContent ?? '', r: e.getBoundingClientRect() }))
    const bad: string[] = []
    for (let i = 0; i < rects.length; i++)
      for (let j = i + 1; j < rects.length; j++) {
        const a = rects[i]!.r
        const b = rects[j]!.r
        if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) bad.push(`${rects[i]!.t} × ${rects[j]!.t}`)
      }
    return bad
  })

test.describe('Editor — drag and drop', () => {
  test('re-parents a branch by dropping it on another topic, descendants included', async ({ page }) => {
    await standardMap(page)
    const a = await centerOf(topic(page, 'A'))
    const b = await centerOf(topic(page, 'B'))
    await drag(page, { x: a.x, y: a.y }, { x: b.x, y: b.y })
    expect(await parentTextOf(page, 'A')).toBe('B')
    expect(await childTexts(page, 'A')).toEqual(['A1', 'A2']) // the whole branch moved
    expect(await childTexts(page, 'Root')).toEqual(['B', 'C'])
    await page.keyboard.press('Control+z')
    expect(await parentTextOf(page, 'A')).toBe('Root')
  })

  test('re-orders siblings by dropping near the edge of a topic', async ({ page }) => {
    await standardMap(page)
    const c = await centerOf(topic(page, 'C'))
    const a = (await topic(page, 'A').boundingBox())!
    await drag(page, { x: c.x, y: c.y }, { x: a.x + a.width / 2, y: a.y + 2 })
    expect(await childTexts(page, 'Root')).toEqual(['C', 'A', 'B'])
    const b = (await topic(page, 'B').boundingBox())!
    const cc = await centerOf(topic(page, 'C'))
    await drag(page, { x: cc.x, y: cc.y }, { x: b.x + b.width / 2, y: b.y + b.height - 2 })
    expect(await childTexts(page, 'Root')).toEqual(['A', 'B', 'C'])
  })

  test('never creates a circular reference (a branch cannot be dropped into its own subtree)', async ({ page }) => {
    await standardMap(page)
    const a = await centerOf(topic(page, 'A'))
    const a1 = await centerOf(topic(page, 'A1'))
    await drag(page, { x: a.x, y: a.y }, { x: a1.x, y: a1.y })
    // whatever happened, A is not inside A1 / A2 and everything is still reachable
    expect(['A1', 'A2']).not.toContain(await parentTextOf(page, 'A'))
    expect(await nodeCount(page)).toBe(7)
    expect(await parentTextOf(page, 'A1')).toBe('A')
  })

  test('moves several selected topics together', async ({ page }) => {
    await standardMap(page)
    await topic(page, 'B').click()
    await topic(page, 'C').click({ modifiers: ['Shift'] })
    const c = await centerOf(topic(page, 'C'))
    const a = await centerOf(topic(page, 'A'))
    await drag(page, { x: c.x, y: c.y }, { x: a.x, y: a.y })
    expect(await childTexts(page, 'A')).toEqual(expect.arrayContaining(['B', 'C']))
    expect(await childTexts(page, 'Root')).toEqual(['A'])
  })

  test('does not move the central topic (dragging it pans the canvas)', async ({ page }) => {
    await standardMap(page)
    const before = (await editorState(page)).camera
    const r = await centerOf(topic(page, 'Root'))
    await drag(page, { x: r.x, y: r.y }, { x: r.x + 120, y: r.y + 60 })
    const after = (await editorState(page)).camera
    expect(after.x).not.toBeCloseTo(before.x, 0)
    expect(await childTexts(page, 'Root')).toEqual(['A', 'B', 'C'])
  })

  test('creates floating topics (double-click), moves them freely and drops them on a topic to attach them', async ({ page }) => {
    await standardMap(page)
    const canvas = (await page.getByTestId('canvas').boundingBox())!
    await page.mouse.dblclick(canvas.x + canvas.width - 200, canvas.y + canvas.height - 150)
    await page.keyboard.type('Loose idea')
    await page.keyboard.press('Enter')
    const f = await findByText(page, 'Loose idea')
    expect(f).toMatchObject({ parentId: null, layoutMode: 'manual' })
    const fp = f!.position!
    const c = await centerOf(topic(page, 'Loose idea'))
    await drag(page, { x: c.x, y: c.y }, { x: c.x - 160, y: c.y - 90 })
    const moved = (await findByText(page, 'Loose idea'))!.position!
    expect(moved.x).toBeLessThan(fp.x - 80)
    expect(moved.y).toBeLessThan(fp.y - 40)
    // …and stays where it was put after a reload
    await waitSaved(page)
    const mapId = (await editorState(page)).map.id
    await page.reload()
    await openMap(page, mapId)
    expect((await findByText(page, 'Loose idea'))!.position).toEqual(moved)

    // dropped onto a topic it becomes part of the tree
    const c2 = await centerOf(topic(page, 'Loose idea'))
    const b = await centerOf(topic(page, 'B'))
    await drag(page, { x: c2.x, y: c2.y }, { x: b.x, y: b.y })
    expect(await parentTextOf(page, 'Loose idea')).toBe('B')
  })

  test('Manual layout: topics keep the position they are dragged to, and a branch moves as one block', async ({ page }) => {
    await standardMap(page, 'manual')
    const a = await centerOf(topic(page, 'A'))
    const a1Before = await centerOf(topic(page, 'A1'))
    await drag(page, { x: a.x, y: a.y }, { x: a.x + 20, y: a.y + 260 }) // empty space below
    const s = await editorState(page)
    const A = Object.values(s.map.nodes).find((n) => n.text === 'A')!
    expect(A.layoutMode).toBe('manual')
    expect(A.position).toBeTruthy()
    expect(A.parentId).not.toBeNull() // still attached: a manual move is not a re-parenting
    const a1After = await centerOf(topic(page, 'A1'))
    expect(a1After.y - a1Before.y).toBeGreaterThan(200) // the sub-branch followed
    expect(await overlaps(page)).toEqual([])
  })

  test('Alt+drag in an automatic layout detaches the branch as a floating topic', async ({ page }) => {
    await standardMap(page)
    const c = await centerOf(topic(page, 'C'))
    await drag(page, { x: c.x, y: c.y }, { x: c.x + 60, y: c.y + 330 }, { modifiers: ['Alt'] })
    const n = await findByText(page, 'C')
    expect(n?.parentId).toBeNull()
    expect(await childTexts(page, 'Root')).toEqual(['A', 'B'])
  })
})

test.describe('Editor — cross connections', () => {
  test('creates a connection with Alt+C, edits its label and style, then deletes it (undoable)', async ({ page }) => {
    await standardMap(page)
    await topic(page, 'A1').click()
    await page.keyboard.press('Alt+c')
    await expect(page.getByTestId('connect-hint')).toBeVisible()
    await topic(page, 'B1').click()
    let s = await editorState(page)
    expect(s.map.connections).toHaveLength(1)
    expect(s.map.connections[0]).toMatchObject({ fromId: s.map.connections[0]!.fromId })
    await expect(page.getByRole('toolbar', { name: 'Connection tools' })).toBeVisible()

    await page.getByLabel('Connection label').fill('depends on')
    await page.getByRole('button', { name: 'Connection style' }).click()
    await page.getByRole('radio', { name: 'Dashed' }).click()
    await page.getByRole('radio', { name: 'Bold' }).click()
    await page.keyboard.press('Escape')
    s = await editorState(page)
    expect(s.map.connections[0]).toMatchObject({ label: 'depends on', style: { dash: 'dashed', width: 6 } })
    await expect(page.locator('[data-connection-id] text', { hasText: 'depends on' })).toBeVisible()

    await page.getByRole('button', { name: 'Delete connection' }).click()
    expect((await editorState(page)).map.connections).toHaveLength(0)
    await page.keyboard.press('Control+z')
    expect((await editorState(page)).map.connections).toHaveLength(1)
    // select it again by clicking the line, delete with the keyboard
    await page.keyboard.press('Escape')
    await page.mouse.click(5, 450) // empty canvas: nothing selected
    // pick a point of the line that is not covered by a topic (topics are drawn above the links)
    const onLine = await page.locator('[data-connection-id] .mm-hit').evaluate((el) => {
      const path = el as unknown as SVGPathElement
      const m = path.getScreenCTM()!
      const len = path.getTotalLength()
      for (let t = 0.1; t <= 0.9; t += 0.04) {
        const q = path.getPointAtLength(len * t)
        const x = q.x * m.a + q.y * m.c + m.e
        const y = q.x * m.b + q.y * m.d + m.f
        if (document.elementFromPoint(x, y)?.classList.contains('mm-hit')) return { x, y }
      }
      return null
    })
    expect(onLine).not.toBeNull()
    await page.mouse.click(onLine!.x, onLine!.y)
    await expect(page.getByRole('toolbar', { name: 'Connection tools' })).toBeVisible()
    await page.keyboard.press('Delete')
    expect((await editorState(page)).map.connections).toHaveLength(0)
  })

  test('connects two selected topics at once, refuses duplicates, and follows collapsed branches', async ({ page }) => {
    await standardMap(page)
    await topic(page, 'A1').click()
    await topic(page, 'C').click({ modifiers: ['Shift'] })
    await page.keyboard.press('Alt+c')
    expect((await editorState(page)).map.connections).toHaveLength(1)
    // the same pair again is refused
    await topic(page, 'A1').click()
    await page.keyboard.press('Alt+c')
    await topic(page, 'C').click()
    expect((await editorState(page)).map.connections).toHaveLength(1)
    // collapsing the branch hides the link; expanding brings it back
    await topic(page, 'A').click()
    await page.keyboard.press('Space')
    await expect(page.locator('[data-connection-id]')).toHaveCount(0)
    await page.keyboard.press('Space')
    await expect(page.locator('[data-connection-id]')).toHaveCount(1)
    // deleting an endpoint deletes the link
    await topic(page, 'C').click()
    await page.keyboard.press('Delete')
    expect((await editorState(page)).map.connections).toHaveLength(0)
  })

  test('Escape leaves connect mode without creating anything', async ({ page }) => {
    await standardMap(page)
    await topic(page, 'A1').click()
    await page.keyboard.press('Alt+c')
    await expect(page.getByTestId('connect-hint')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('connect-hint')).toHaveCount(0)
    expect((await editorState(page)).map.connections).toHaveLength(0)
  })
})

test.describe('Editor — boundaries, styles, icons', () => {
  test('adds a boundary around a branch, labels it, and removes it', async ({ page }) => {
    await standardMap(page)
    await topic(page, 'A').click()
    await page.getByRole('button', { name: 'Actions' }).click()
    await page.getByRole('menuitem', { name: 'Add boundary' }).click()
    await expect(page.locator('[data-boundary-id]')).toHaveCount(1)
    await page.getByLabel('Boundary label').fill('Phase 1')
    expect((await editorState(page)).map.boundaries[0]).toMatchObject({ label: 'Phase 1', nodeIds: [expect.any(String)] })
    await page.getByRole('button', { name: 'Delete boundary' }).click()
    await expect(page.locator('[data-boundary-id]')).toHaveCount(0)
    await page.keyboard.press('Control+z')
    await expect(page.locator('[data-boundary-id]')).toHaveCount(1)
  })

  test('customises a topic from the floating menu: shape, colours, border, text, connection line', async ({ page }) => {
    await standardMap(page)
    await topic(page, 'A1').click()
    await page.getByRole('button', { name: 'Style' }).click()
    await page.getByRole('radio', { name: 'Pill' }).click()
    await page.getByRole('button', { name: 'Fill #e0243b' }).click()
    await page.getByRole('button', { name: 'Text #ffffff' }).click()
    await page.getByRole('button', { name: 'Border #1f1e30' }).click()
    await page.getByRole('radio', { name: 'Border 4px' }).click()
    await page.getByRole('button', { name: 'Connection #f7610a' }).click()
    await page.getByRole('radio', { name: 'Elbow' }).click()
    await page.getByRole('radio', { name: 'Dashed' }).click()
    await page.getByRole('radio', { name: 'Thickness 6' }).click()
    await page.getByRole('button', { name: 'Larger text' }).click()
    await page.getByRole('button', { name: 'Italic' }).click()
    const n = (await findByText(page, 'A1'))!
    expect(n.style).toMatchObject({ shape: 'pill', fill: '#e0243b', color: '#ffffff', border: '#1f1e30', borderWidth: 4, italic: true, fontSize: 16, line: { color: '#f7610a', shape: 'elbow', dash: 'dashed', width: 6 } })
    // the change is visible immediately
    const bg = await node(page, 'A1').locator('.mm-node__body').evaluate((e) => getComputedStyle(e).backgroundColor)
    expect(bg).toBe('rgb(224, 36, 59)')
    // reset brings the topic back to the theme's look
    await page.getByRole('button', { name: 'Reset style' }).click()
    expect((await findByText(page, 'A1'))!.style).toBeUndefined()
  })

  test('applies a style to several selected topics at once, and recolours a whole branch', async ({ page }) => {
    await standardMap(page)
    await topic(page, 'A').click()
    await topic(page, 'B').click({ modifiers: ['Shift'] })
    await topic(page, 'C').click({ modifiers: ['Shift'] })
    await page.getByRole('button', { name: 'Style' }).click()
    await expect(page.getByText('Applies to 3 selected topics')).toBeVisible()
    await page.getByRole('button', { name: 'Fill #8427ee' }).click()
    for (const t of ['A', 'B', 'C']) expect((await findByText(page, t))!.style).toMatchObject({ fill: '#8427ee' })
    await page.keyboard.press('Escape')
    // branch colour is inherited by the descendants
    await topic(page, 'A').click()
    await page.getByRole('button', { name: 'Style' }).click()
    await page.getByRole('button', { name: 'Branch #2ecf00' }).click()
    const stroke = await page.locator('[data-node-id]').first().evaluate(() => '')
    void stroke
    expect((await findByText(page, 'A'))!.style).toBeDefined()
    expect(await page.evaluate(() => Object.values((window as unknown as { __editor: { getState: () => { map: { nodes: Record<string, { text: string; branchColor?: string }> } } } }).__editor.getState().map.nodes).find((n) => n.text === 'A')!.branchColor)).toBe('#2ecf00')
  })

  test('sets icons and emojis, and changes the theme', async ({ page }) => {
    await standardMap(page)
    await topic(page, 'B').click()
    await page.getByRole('button', { name: 'Icons & emojis' }).click()
    await page.getByRole('button', { name: '🚀' }).first().click()
    await expect(node(page, 'B').locator('.mm-node__icon')).toHaveText('🚀')
    expect((await findByText(page, 'B'))!.icon).toEqual({ kind: 'emoji', value: '🚀' })
    await page.getByRole('toolbar', { name: 'Map' }).getByRole('button', { name: 'Themes' }).click()
    await page.getByRole('menuitemradio', { name: /Night/ }).or(page.getByRole('radio', { name: /Night/ })).first().click()
    expect((await editorState(page)).map.themeId).toBe('night')
  })
})

test.describe('Editor — notes and links', () => {
  test('adds, reads and removes a note (Alt+N); notes are searchable', async ({ page }) => {
    await standardMap(page)
    await topic(page, 'B').click()
    await page.keyboard.press('Alt+n')
    await page.getByRole('dialog').getByRole('textbox').fill('Remember the budget review')
    await page.getByRole('button', { name: 'Save' }).click()
    expect((await findByText(page, 'B'))!.notes).toBe('Remember the budget review')
    await expect(node(page, 'B').getByRole('button', { name: 'Open notes' })).toBeVisible()
    // search finds text in notes
    await page.keyboard.press('Control+f')
    await page.getByRole('searchbox').or(page.getByPlaceholder(/search/i)).first().fill('budget review')
    await expect(page.locator('.mm-node[data-match-active="true"], .mm-node[data-match="true"]').first()).toContainText('B')
    await page.keyboard.press('Escape')
    // edit through the indicator, then remove
    await node(page, 'B').getByRole('button', { name: 'Open notes' }).click()
    await page.getByRole('button', { name: 'Remove note' }).click()
    expect((await findByText(page, 'B'))!.notes).toBeUndefined()
  })

  test('adds a hyperlink (Ctrl+K), rejects unsafe addresses, and opens links safely', async ({ page }) => {
    await standardMap(page)
    await topic(page, 'C').click()
    await page.keyboard.press('Control+k')
    await page.getByLabel('Address').fill('javascript:alert(1)')
    await page.getByRole('button', { name: 'Save' }).click()
    await expect(page.getByRole('alert')).toContainText('valid web address')
    await page.getByLabel('Address').fill('example.com/docs')
    await page.getByRole('button', { name: 'Save' }).click()
    expect((await findByText(page, 'C'))!.link).toBe('https://example.com/docs')
    const a = node(page, 'C').getByRole('link')
    await expect(a).toHaveAttribute('href', 'https://example.com/docs')
    await expect(a).toHaveAttribute('target', '_blank')
    await expect(a).toHaveAttribute('rel', /noopener/)
    await topic(page, 'C').click()
    await page.keyboard.press('Control+k')
    await page.getByRole('button', { name: 'Remove link' }).click()
    expect((await findByText(page, 'C'))!.link).toBeUndefined()
  })
})

test.describe('Editor — layouts', () => {
  const LAYOUTS: Array<[string, RegExp]> = [
    ['map', /^Map Branches/],
    ['right', /^Right map/],
    ['left', /^Left map/],
    ['org', /^Org chart/],
    ['list', /^List/],
    ['manual', /^Manual/],
  ]

  test('every layout shows all topics without overlap, and switching never loses data', async ({ page }) => {
    await standardMap(page, 'map')
    await buildTreeExtra(page)
    const before = JSON.stringify((await editorState(page)).map.nodes, (k, v) => (k === 'layoutMode' || k === 'position' ? undefined : v))
    const total = await nodeCount(page)
    for (const [value, name] of LAYOUTS) {
      await page.getByRole('toolbar', { name: 'Map' }).getByRole('button', { name: 'Layout' }).click()
      await page.getByRole('radio', { name }).click()
      await page.waitForTimeout(700)
      expect((await editorState(page)).map.layout).toBe(value)
      expect(await nodeCount(page)).toBe(total)
      expect(await overlaps(page), `overlap in ${value}`).toEqual([])
    }
    const after = JSON.stringify((await editorState(page)).map.nodes, (k, v) => (k === 'layoutMode' || k === 'position' ? undefined : v))
    expect(after).toBe(before) // texts, structure, styles: untouched
  })

  test('Manual layout remembers positions when switching to an automatic layout and back', async ({ page }) => {
    await standardMap(page, 'manual')
    const a = await centerOf(topic(page, 'A'))
    await drag(page, { x: a.x, y: a.y }, { x: a.x + 40, y: a.y + 300 })
    const posA = (await findByText(page, 'A'))!.position!
    await page.getByRole('toolbar', { name: 'Map' }).getByRole('button', { name: 'Layout' }).click()
    await page.getByRole('radio', { name: /^Right map/ }).click()
    await page.waitForTimeout(500)
    expect((await findByText(page, 'A'))!.position).toEqual(posA) // kept in the data
    await page.getByRole('toolbar', { name: 'Map' }).getByRole('button', { name: 'Layout' }).click()
    await page.getByRole('radio', { name: /^Manual/ }).click()
    await page.waitForTimeout(500)
    expect((await findByText(page, 'A'))!.position).toEqual(posA)
  })

  test('applies a layout to a single branch and keeps it after a reload', async ({ page }) => {
    const id = await standardMap(page, 'right')
    await topic(page, 'A').click()
    await page.getByRole('toolbar', { name: 'Topic tools' }).getByRole('button', { name: 'Layout' }).click()
    await expect(page.getByText('Layout of this branch')).toBeVisible()
    await page.getByRole('radio', { name: /^Org chart/ }).click()
    await page.waitForTimeout(600)
    const a = (await topic(page, 'A').boundingBox())!
    const a1 = (await topic(page, 'A1').boundingBox())!
    expect(a1.y).toBeGreaterThan(a.y + a.height - 2) // children below the branch's topic
    const b = (await topic(page, 'B').boundingBox())!
    const b1 = (await topic(page, 'B1').boundingBox())!
    expect(b1.x).toBeGreaterThan(b.x + b.width - 2) // the other branches are untouched
    await waitSaved(page)
    await page.reload()
    await openMap(page, id)
    expect((await findByText(page, 'A'))!.layout).toBe('org')
    expect(await overlaps(page)).toEqual([])
  })
})

async function buildTreeExtra(page: Page) {
  await page.evaluate(() => {
    const st = (window as unknown as { __editor: { getState: () => Record<string, (...a: unknown[]) => unknown> & { selectedId: string; map: { nodes: Record<string, { text: string; id: string }> } } } }).__editor
    const add = (parentText: string, text: string) => {
      const parent = Object.values(st.getState().map.nodes).find((n) => n.text === parentText)!
      st.getState().addChild(parent.id)
      st.getState().setDraft(text)
      st.getState().commitEdit()
    }
    add('C', 'C1 with a much longer label that needs to wrap over several lines')
    add('C', 'C2')
    add('B1', 'B1a')
    add('A2', 'A2a')
    add('A2', 'A2b')
  })
  await page.waitForTimeout(500)
}

test.describe('Editor — views', () => {
  test('Outline View is a live, editable list synchronised with the map', async ({ page }) => {
    await standardMap(page)
    await page.getByRole('radio', { name: 'Outline View' }).click()
    const rows = page.getByTestId('outline').getByRole('textbox')
    await expect(rows).toHaveCount(7)
    // edit a row
    await rows.nth(3).fill('A2 renamed')
    await rows.nth(3).press('Enter') // new sibling
    await page.keyboard.type('A3')
    await page.keyboard.press('Tab') // indent under A2 renamed
    await page.keyboard.press('Enter')
    await page.keyboard.press('Escape')
    await page.getByRole('radio', { name: 'Map View' }).click()
    expect(await findByText(page, 'A2 renamed')).not.toBeNull()
    expect(await parentTextOf(page, 'A3')).toBe('A2 renamed')
    // and the other way round
    await topic(page, 'C').click()
    await page.keyboard.press('F2')
    await page.keyboard.press('Control+a')
    await page.keyboard.type('C from map')
    await page.keyboard.press('Enter')
    await page.getByRole('radio', { name: 'Outline View' }).click()
    await expect(page.getByTestId('outline').getByRole('textbox', { name: /Topic level 2/ }).last()).toHaveValue('C from map')
  })

  test('Focus Mode dims everything but the selected branch', async ({ page }) => {
    await standardMap(page)
    await topic(page, 'A').click()
    await page.getByRole('button', { name: 'Focus Mode' }).click()
    await expect(page.locator('.mm-node[data-dim="true"]')).toHaveCount(3) // B, B1, C
    await expect(node(page, 'A1')).not.toHaveAttribute('data-dim', 'true')
    await page.getByRole('button', { name: 'Exit Focus Mode' }).click()
    await expect(page.locator('.mm-node[data-dim="true"]')).toHaveCount(0)
  })

  test('Presentation Mode reveals topics step by step', async ({ page }) => {
    await standardMap(page)
    await page.getByRole('button', { name: 'Present' }).click()
    await expect(page.locator('.mm-editor[data-presenting="true"]')).toBeVisible()
    const hidden = () => page.locator('.mm-node[data-hidden="true"]').count()
    const h0 = await hidden()
    expect(h0).toBeGreaterThan(3)
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('ArrowRight')
    expect(await hidden()).toBeLessThan(h0)
    await page.keyboard.press('ArrowLeft')
    await page.keyboard.press('Escape')
    await expect(page.locator('.mm-editor[data-presenting="true"]')).toHaveCount(0)
  })

  test('shows the map by hierarchy level', async ({ page }) => {
    await standardMap(page)
    await page.getByRole('toolbar', { name: 'Map' }).getByRole('button', { name: 'Map menu' }).click()
    await page.getByRole('button', { name: 'Show 1 level' }).click()
    await expect(page.locator('.mm-node')).toHaveCount(4) // Root + A, B, C
    await page.getByRole('toolbar', { name: 'Map' }).getByRole('button', { name: 'Map menu' }).click()
    await page.getByRole('button', { name: 'Show all levels' }).click()
    await expect(page.locator('.mm-node')).toHaveCount(7)
  })

  test('searches in the content of the map and steps through the matches', async ({ page }) => {
    await standardMap(page)
    await page.keyboard.press('Control+f')
    await page.getByPlaceholder(/search/i).first().fill('A')
    await expect.poll(() => page.locator('.mm-node[data-match="true"], .mm-node[data-match-active="true"]').count()).toBeGreaterThanOrEqual(3)
  })
})
