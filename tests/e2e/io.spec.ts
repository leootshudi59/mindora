import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { buildTree, editorState, newBlankMap, openMap, seedBigMap } from './helpers'

async function richMap(page: Page) {
  const id = await newBlankMap(page, 'Export me')
  await buildTree(page, ['Root', ['Alpha', ['Alpha 1'], ['Alpha 2']], ['Beta', ['Beta 1']], ['Gamma']])
  await page.evaluate(() => {
    const s = (window as unknown as { __editor: { getState: () => Record<string, (...a: unknown[]) => unknown> & { map: { nodes: Record<string, { id: string; text: string }> } } } }).__editor.getState()
    const by = (t: string) => Object.values(s.map.nodes).find((n) => n.text === t)!.id
    s.setNotes(by('Alpha 1'), 'A note with <angle> & ampersand')
    s.setLink(by('Beta'), 'example.com')
    s.setIcon({ kind: 'emoji', value: '🚀' }, by('Gamma'))
    s.addConnection(by('Alpha 2'), by('Beta 1'))
    s.addBoundary([by('Alpha')])
    s.collapseBranch(by('Beta'), true)
  })
  await page.waitForTimeout(600)
  return id
}

async function download(page: Page, format: string) {
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  await page.locator(`[data-format="${format}"]`).click()
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download' }).click()])
  const path = await dl.path()
  return { name: dl.suggestedFilename(), buf: await readFile(path!) }
}

test.describe('Export', () => {
  test('exports Markdown (list), Markdown + Mermaid, plain text and JSON', async ({ page }) => {
    await richMap(page)
    const md = await download(page, 'md')
    expect(md.name).toBe('Export me.md')
    const mdText = md.buf.toString('utf8')
    expect(mdText).toContain('# Root')
    expect(mdText).toContain('- [Beta](https://example.com/)')
    expect(mdText).toContain('  - Beta 1') // collapsed branches are exported too
    expect(mdText).toContain('> A note with')
    expect(mdText).toContain('- Alpha 2 → Beta 1')

    const mer = (await download(page, 'mermaid')).buf.toString('utf8')
    expect(mer).toContain('```mermaid\nmindmap')
    expect(mer).toContain('(("Root"))')

    const txt = (await download(page, 'txt')).buf.toString('utf8')
    expect(txt).toContain('  - Alpha 2')

    const json = JSON.parse((await download(page, 'json')).buf.toString('utf8'))
    expect(json).toMatchObject({ app: 'mindora', format: 'mindora-map', version: 2 })
    expect(Object.keys(json.map.nodes)).toHaveLength(7)
    expect(json.map.connections).toHaveLength(1)
    expect(json.map.boundaries).toHaveLength(1)
  })

  test('exports a FreeMind file', async ({ page }) => {
    await richMap(page)
    const mm = await download(page, 'freemind')
    expect(mm.name).toBe('Export me.mm')
    const xml = mm.buf.toString('utf8')
    expect(xml.startsWith('<map version="1.0.1">')).toBe(true)
    expect(xml).toContain('TEXT="Alpha 1"')
    expect(xml).toContain('<arrowlink')
    expect(xml).toContain('FOLDED="true"')
  })

  test('exports SVG, PNG and PDF of the whole map — even when it is far larger than the screen', async ({ page }) => {
    await richMap(page)
    const svg = (await download(page, 'svg')).buf.toString('utf8')
    expect(svg.startsWith('<svg')).toBe(true)
    expect(svg).toContain('Alpha 2')
    expect(svg).toContain('stroke-dasharray="7 6"') // the boundary is drawn
    expect(svg).toContain('🚀')
    expect(svg).toContain('font-face') // the font travels with the file

    const png = (await download(page, 'png')).buf
    expect([...png.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    expect(png.length).toBeGreaterThan(3000)

    const pdf = await download(page, 'pdf')
    expect(pdf.name).toBe('Export me.pdf')
    expect(pdf.buf.subarray(0, 5).toString('latin1')).toBe('%PDF-')
    expect(pdf.buf.subarray(-6).toString('latin1')).toContain('%%EOF')
    expect(pdf.buf.length).toBeGreaterThan(3000)
  })

  test('the image export contains the entire map, not only the visible area', async ({ page }) => {
    const id = await seedBigMap(page, 300)
    await openMap(page, id)
    await page.getByTestId('canvas').click({ position: { x: 5, y: 450 } })
    // zoom in so that only a small part of the map is on screen
    await page.keyboard.press('0')
    await page.keyboard.press('+')
    await page.keyboard.press('+')
    await page.waitForTimeout(500)
    const svg = (await download(page, 'svg')).buf.toString('utf8')
    const dims = /width="(\d+)" height="(\d+)"/.exec(svg)!
    expect(Number(dims[1])).toBeGreaterThan(1800)
    for (const t of ['Topic 1 ', 'Topic 150', 'Topic 299']) expect(svg).toContain(t)
    expect((svg.match(/<text /g) ?? []).length).toBeGreaterThanOrEqual(300)
  })

  test('can include collapsed branches in graphic exports', async ({ page }) => {
    await richMap(page)
    const collapsed = (await download(page, 'svg')).buf.toString('utf8')
    expect(collapsed).not.toContain('>Beta 1<')
    await page.getByRole('button', { name: 'Export', exact: true }).click()
    await page.locator('[data-format="svg"]').click()
    await page.getByLabel('Include collapsed branches').check()
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download' }).click()])
    expect((await readFile((await dl.path())!)).toString('utf8')).toContain('>Beta 1<')
  })
})

test.describe('Import, backup and restore', () => {
  const file = (name: string, text: string, mimeType = 'application/json') => ({ name, mimeType, buffer: Buffer.from(text) })

  async function openData(page: Page) {
    await page.goto('/')
    await page.getByRole('button', { name: /Saved on this device/ }).click()
    await expect(page.getByRole('dialog', { name: 'Your data' })).toBeVisible()
  }

  test('imports a Mindora JSON file after validating it, never overwriting anything', async ({ page }) => {
    await richMap(page)
    const json = (await download(page, 'json')).buf.toString('utf8')
    await openData(page)
    await page.getByLabel('Mind map files').setInputFiles(file('export.json', json))
    await expect(page.getByTestId('import-preview')).toContainText('Export me')
    await expect(page.getByTestId('import-preview')).toContainText('7 topics')
    const before = await page.evaluate(() => (window as unknown as { __library: { getState: () => { maps: unknown[] } } }).__library.getState().maps.length)
    await page.getByRole('button', { name: /Import 1 mind map/ }).click()
    await expect.poll(() => page.evaluate(() => (window as unknown as { __library: { getState: () => { maps: unknown[] } } }).__library.getState().maps.length)).toBe(before + 1)
    // the original is still there next to the imported copy
    expect(await page.evaluate(() => (window as unknown as { __library: { getState: () => { maps: Array<{ title: string }> } } }).__library.getState().maps.filter((m) => m.title === 'Export me').length)).toBe(2)
  })

  test('imports a FreeMind file', async ({ page }) => {
    const mm = `<map version="1.0.1"><node ID="r" TEXT="From FreeMind"><node TEXT="Left one" POSITION="left"/><node TEXT="Right one" POSITION="right" FOLDED="true"><node TEXT="Hidden"/></node></node></map>`
    await openData(page)
    await page.getByLabel('Mind map files').setInputFiles(file('mind.mm', mm, 'text/xml'))
    await expect(page.getByTestId('import-preview')).toContainText('From FreeMind')
    await page.getByRole('button', { name: /Import 1 mind map/ }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await page.goto('/maps')
    await page.getByRole('link', { name: /Open From FreeMind$/ }).click()
    await expect(page).toHaveURL(/\/map\//)
    await page.waitForFunction(() => (window as unknown as { __editor: { getState: () => { status: string } } }).__editor.getState().status === 'ready')
    const s = await editorState(page)
    expect(Object.values(s.map.nodes).map((n) => n.text).sort()).toEqual(['From FreeMind', 'Hidden', 'Left one', 'Right one'])
  })

  test('rejects invalid files with a clear message and changes nothing', async ({ page }) => {
    await openData(page)
    const before = await page.evaluate(() => (window as unknown as { __library: { getState: () => { maps: unknown[] } } }).__library.getState().maps.length)
    for (const [name, content] of [['broken.json', '{ not json'], ['random.json', '{"hello":1}'], ['future.json', JSON.stringify({ app: 'mindora', version: 99, map: { nodes: { a: { id: 'a', text: 'x' } } } })], ['bad.mm', '<html></html>']] as const) {
      await page.getByLabel('Mind map files').setInputFiles(file(name, content))
      await expect(page.getByTestId('import-preview')).toContainText(name)
      await expect(page.getByRole('alert')).toBeVisible()
      await expect(page.getByRole('button', { name: /^Import \d/ })).toHaveCount(0)
      await page.getByRole('button', { name: 'Back', exact: true }).click()
    }
    expect(await page.evaluate(() => (window as unknown as { __library: { getState: () => { maps: unknown[] } } }).__library.getState().maps.length)).toBe(before)
  })

  test('backs up the whole library and restores it (merge, then replace)', async ({ page }) => {
    await page.goto('/')
    await page.getByRole('button', { name: /Saved on this device/ }).click()
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download' }).first().click()])
    const backup = (await readFile((await dl.path())!)).toString('utf8')
    expect(dl.suggestedFilename()).toMatch(/^mindora-backup-\d{4}-\d{2}-\d{2}\.json$/)
    const parsed = JSON.parse(backup)
    expect(parsed.format).toBe('mindora-library')
    expect(parsed.maps.length).toBeGreaterThan(3)
    await page.keyboard.press('Escape')

    const count = () => page.evaluate(() => (window as unknown as { __library: { getState: () => { maps: unknown[] } } }).__library.getState().maps.length)
    const n = await count()

    // merge: everything is kept, colliding maps come back as copies
    await page.getByRole('button', { name: /Saved on this device/ }).click()
    await page.getByLabel('Backup file').setInputFiles(file('b.json', backup))
    await expect(page.getByTestId('restore-preview')).toContainText('Valid backup')
    await page.getByRole('button', { name: 'Restore', exact: true }).click()
    await expect.poll(count).toBe(n * 2)

    // replace: back to exactly what the backup contains
    await page.getByRole('button', { name: /Saved on this device/ }).click()
    await page.getByLabel('Backup file').setInputFiles(file('b.json', backup))
    await page.getByRole('radio', { name: /Replace my library/ }).click()
    await page.getByRole('button', { name: 'Replace my library' }).click()
    await expect.poll(count).toBe(n)
    await page.reload()
    await expect.poll(count).toBe(n)
  })

  test('refuses a corrupt backup without touching the library', async ({ page }) => {
    await openData(page)
    const before = await page.evaluate(() => (window as unknown as { __library: { getState: () => { maps: unknown[] } } }).__library.getState().maps.length)
    await page.getByLabel('Backup file').setInputFiles(file('bad.json', JSON.stringify({ format: 'mindora-library', maps: [{ nope: 1 }] })))
    await expect(page.getByTestId('import-error')).toBeVisible()
    expect(await page.evaluate(() => (window as unknown as { __library: { getState: () => { maps: unknown[] } } }).__library.getState().maps.length)).toBe(before)
  })

  test('saved versions: save a named version, edit, then restore it', async ({ page }) => {
    await newBlankMap(page, 'Versioned')
    await buildTree(page, ['Root', ['Keep me']])
    await page.getByRole('toolbar', { name: 'Map' }).getByRole('button', { name: 'Map menu' }).click()
    await page.getByRole('menuitem', { name: 'Save a version…' }).click()
    await page.getByLabel('Name (optional)').fill('Before cleanup')
    await page.getByRole('button', { name: 'Save current version' }).click()
    await expect(page.getByRole('list', { name: 'Saved versions' })).toContainText('Before cleanup')
    await page.getByRole('dialog').getByText('Close', { exact: true }).click()
    await page.evaluate(() => {
      const s = (window as unknown as { __editor: { getState: () => Record<string, (...a: unknown[]) => unknown> & { map: { nodes: Record<string, { id: string; text: string }> } } } }).__editor.getState()
      s.deleteNode(Object.values(s.map.nodes).find((n) => n.text === 'Keep me')!.id)
    })
    expect((await editorState(page)).map.nodes && Object.values((await editorState(page)).map.nodes).some((n) => n.text === 'Keep me')).toBe(false)
    await page.getByRole('toolbar', { name: 'Map' }).getByRole('button', { name: 'Map menu' }).click()
    await page.getByRole('menuitem', { name: 'Version history…' }).click()
    await page.getByRole('button', { name: 'Restore this version' }).first().click()
    await expect.poll(async () => Object.values((await editorState(page)).map.nodes).some((n) => n.text === 'Keep me')).toBe(true)
  })
})
