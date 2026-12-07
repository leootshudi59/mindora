import { stat } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import { buildTree, editorState, findByText, newBlankMap, openMap, seedBigMap, topic, waitSaved } from './helpers'

test.describe('Touch', () => {
  test.use({ hasTouch: true, viewport: { width: 820, height: 1000 } })

  test('pans with one finger and pinches to zoom around the fingers', async ({ page }) => {
    await newBlankMap(page)
    await buildTree(page, ['Root', ['A'], ['B'], ['C']])
    const cdp = await page.context().newCDPSession(page)
    const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', pts: Array<{ x: number; y: number }>) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map((p, i) => ({ x: p.x, y: p.y, id: i })) })
    const c0 = (await editorState(page)).camera

    // one-finger pan on the background
    await send('touchStart', [{ x: 120, y: 700 }])
    for (let i = 1; i <= 8; i++) await send('touchMove', [{ x: 120 + i * 20, y: 700 - i * 15 }])
    await send('touchEnd', [])
    await page.waitForTimeout(100)
    const c1 = (await editorState(page)).camera
    expect(c1.x - c0.x).toBeGreaterThan(120)
    expect(c1.y - c0.y).toBeLessThan(-90)
    expect(c1.k).toBeCloseTo(c0.k, 3)

    // two-finger pinch out around the centre of the fingers
    const cx = 410
    const cy = 600
    await send('touchStart', [{ x: cx - 40, y: cy }, { x: cx + 40, y: cy }])
    for (let i = 1; i <= 10; i++) await send('touchMove', [{ x: cx - 40 - i * 12, y: cy }, { x: cx + 40 + i * 12, y: cy }])
    await send('touchEnd', [])
    await page.waitForTimeout(100)
    const c2 = (await editorState(page)).camera
    expect(c2.k).toBeGreaterThan(c1.k * 1.8)
    // the world point between the fingers stays between the fingers
    const rect = (await page.getByTestId('canvas').boundingBox())!
    const w1 = { x: (cx - rect.x - c1.x) / c1.k, y: (cy - rect.y - c1.y) / c1.k }
    const w2 = { x: (cx - rect.x - c2.x) / c2.k, y: (cy - rect.y - c2.y) / c2.k }
    expect(Math.abs(w1.x - w2.x)).toBeLessThan(4)
    expect(Math.abs(w1.y - w2.y)).toBeLessThan(4)
  })

  test('a quick tap selects a topic; the floating toolbar and menus work on touch', async ({ page }) => {
    await newBlankMap(page)
    await buildTree(page, ['Root', ['Tap me']])
    await page.keyboard.press('Escape')
    await topic(page, 'Tap me').tap()
    await expect(page.getByRole('toolbar', { name: 'Topic tools' })).toBeVisible()
    await page.getByRole('button', { name: 'Actions' }).tap()
    await expect(page.getByRole('menuitem', { name: 'Add child' })).toBeVisible()
  })
})

test.describe('macOS keyboard conventions', () => {
  test('⌘ works like Ctrl for undo / redo / select all / bold, and ⌥C works whatever character Option+C types', async ({ page }) => {
    await newBlankMap(page)
    await buildTree(page, ['Root', ['A', ['A1']], ['B']])
    await topic(page, 'A1').click()
    await page.keyboard.press('Meta+b')
    expect((await findByText(page, 'A1'))!.style).toMatchObject({ bold: true })
    await page.keyboard.press('Meta+z')
    expect((await findByText(page, 'A1'))!.style?.bold).toBeUndefined()
    await page.keyboard.press('Meta+y')
    await page.keyboard.press('Meta+z')
    await page.keyboard.press('Meta+Shift+z')
    expect((await findByText(page, 'A1'))!.style).toMatchObject({ bold: true })
    await page.keyboard.press('Meta+a')
    expect((await editorState(page)).selectedIds).toHaveLength(4)

    // On a Mac, Option+C types "ç": the shortcut must still be recognised through the physical key
    await page.keyboard.press('Escape')
    await topic(page, 'A1').click()
    await page.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ç', code: 'KeyC', altKey: true, bubbles: true })))
    await expect(page.getByTestId('connect-hint')).toBeVisible()
    await page.keyboard.press('Escape')
  })
})

test.describe('Storage errors', () => {
  test('shows a clear, retryable error when the browser refuses to save, and recovers', async ({ page }) => {
    const id = await newBlankMap(page, 'Fragile')
    await buildTree(page, ['Root', ['Safe']])
    await waitSaved(page)
    // simulate a full disk: every write is rejected
    await page.evaluate(() => {
      const w = window as unknown as { __db: { maps: { put: (...a: unknown[]) => Promise<unknown> } }; __realPut?: unknown }
      w.__realPut = w.__db.maps.put.bind(w.__db.maps)
      w.__db.maps.put = () => Promise.reject(Object.assign(new Error('The quota has been exceeded.'), { name: 'QuotaExceededError' }))
    })
    await topic(page, 'Safe').click()
    await page.keyboard.press('Enter')
    await page.keyboard.type('Unsaved work')
    await page.keyboard.press('Enter')
    await expect(page.getByTestId('save-status')).toHaveAttribute('data-status', 'error', { timeout: 8000 })
    await expect(page.getByTestId('save-status')).toContainText('Not saved')
    await expect(page.getByText(/storage is full/i).first()).toBeVisible()
    // the work is still there in memory
    expect(await findByText(page, 'Unsaved work')).not.toBeNull()
    // storage comes back: Retry saves everything
    await page.evaluate(() => {
      const w = window as unknown as { __db: { maps: { put: unknown } }; __realPut: unknown }
      w.__db.maps.put = w.__realPut
    })
    await page.getByRole('button', { name: 'Retry' }).click()
    await waitSaved(page)
    await page.reload()
    await openMap(page, id)
    expect(await findByText(page, 'Unsaved work')).not.toBeNull()
  })

  test('the library reports a failed write instead of pretending it worked', async ({ page }) => {
    await page.goto('/maps')
    await expect(page.getByRole('link', { name: /Open Product launch$/ }).first()).toBeVisible() // seeded and loaded
    await page.evaluate(() => {
      const w = window as unknown as { __db: { maps: { bulkPut: (...a: unknown[]) => Promise<unknown> } } }
      w.__db.maps.bulkPut = () => Promise.reject(Object.assign(new Error('The quota has been exceeded.'), { name: 'QuotaExceededError' }))
    })
    await page.getByRole('link', { name: /Open Product launch$/ }).first().click({ button: 'right', position: { x: 120, y: 70 } })
    await page.getByRole('menuitem', { name: 'Rename' }).click()
    await page.getByRole('dialog').getByLabel('Name', { exact: true }).fill('Will not stick')
    await page.getByRole('button', { name: 'Rename', exact: true }).click()
    await expect(page.getByText(/storage is full/i).first()).toBeVisible()
    await expect(page.getByText('Will not stick')).toHaveCount(0) // the list was re-read from the database
  })
})

test.describe('Free forever — no limits, no paywall', () => {
  test('no pricing, premium, upgrade or credits anywhere in the app', async ({ page }) => {
    const banned = /\b(upgrade|premium|pricing|subscribe|subscription|credits?|paywall|free plan|trial|pro plan|go pro)\b/i
    for (const url of ['/', '/maps', '/recents', '/favorites', '/trash']) {
      await page.goto(url)
      await page.waitForTimeout(300)
      expect(await page.locator('body').innerText(), url).not.toMatch(banned)
    }
    await openMap(page)
    await page.getByRole('button', { name: 'Export', exact: true }).click()
    expect(await page.getByRole('dialog').innerText()).not.toMatch(banned)
  })

  test('opens, edits and exports a 1 500-topic map; creates 150 maps', async ({ page }) => {
    test.setTimeout(120_000)
    const id = await seedBigMap(page, 1500)
    await openMap(page, id)
    await expect(page.locator('.mm-node').first()).toBeVisible()
    await page.evaluate(() => {
      const s = (window as unknown as { __editor: { getState: () => { addChild: (id: string) => void; setDraft: (t: string) => void; commitEdit: () => void } } }).__editor.getState()
      s.addChild('n1')
      s.setDraft('Added on a huge map')
      s.commitEdit()
    })
    expect((await findByText(page, 'Added on a huge map'))?.parentId).toBe('n1')
    await page.getByRole('button', { name: 'Export', exact: true }).click()
    await page.locator('[data-format="json"]').click()
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download' }).click()])
    expect((await stat((await dl.path())!)).size).toBeGreaterThan(100_000)

    await page.goto('/maps')
    await page.waitForFunction(() => !!(window as unknown as { __library?: unknown }).__library)
    const total = await page.evaluate(async () => {
      const lib = (window as unknown as { __library: { getState: () => { createMap: (i: { title: string; folderId: null }) => Promise<unknown>; maps: unknown[] } } }).__library
      for (let i = 0; i < 150; i++) await lib.getState().createMap({ title: `Many ${i}`, folderId: null })
      return lib.getState().maps.length
    })
    expect(total).toBeGreaterThanOrEqual(150)
  })
})
