import { expect, test } from '@playwright/test'

const pageOf = (page: import('@playwright/test').Page) => ({
  newMapViaDialog: async (name: string, opts: { template?: string } = {}) => {
    await page.getByRole('button', { name: /^New/ }).first().click()
    await page.getByRole('menuitem', { name: 'Mind map' }).click()
    if (opts.template) await page.locator(`[data-template="${opts.template}"]`).first().click()
    await page.getByRole('dialog').getByLabel('Name', { exact: true }).fill(name)
    await page.getByRole('button', { name: 'Create' }).click()
    await expect(page).toHaveURL(/\/map\//)
  },
  backToLibrary: async () => {
    await page.getByRole('button', { name: 'Back to library' }).click()
    await expect(page).toHaveURL(/\/$/)
  },
})

test.describe('Library', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/maps')
    await expect(page.getByRole('heading', { name: 'Mind maps', level: 1 })).toBeVisible()
  })

  test('creates a mind map, which appears in the library and survives a reload', async ({ page }) => {
    const ui = pageOf(page)
    await ui.newMapViaDialog('E2E created map')
    // a fresh map opens with its central topic being edited
    await page.keyboard.type('Hello centre')
    await page.keyboard.press('Enter')
    await page.waitForTimeout(700)
    await ui.backToLibrary()
    await page.goto('/maps')
    await expect(page.getByText('E2E created map').first()).toBeVisible()
    await page.reload()
    await expect(page.getByText('E2E created map').first()).toBeVisible()
  })

  test('creates maps from the five templates', async ({ page }) => {
    const ui = pageOf(page)
    for (const [id, centre] of [['brainstorming', 'Brainstorming'], ['project', 'Project name'], ['notes', 'Topic'], ['org', 'CEO'], ['family', 'Grandfather']] as const) {
      await page.goto('/maps')
      await ui.newMapViaDialog(`T ${id}`, { template: id })
      await expect(page.locator('.mm-node', { hasText: centre }).first()).toBeVisible()
      const n = await page.locator('.mm-node').count()
      expect(n).toBeGreaterThan(8)
    }
  })

  test('renames, duplicates, favorites, moves to a folder, trashes, restores and deletes permanently', async ({ page }) => {
    const ui = pageOf(page)
    await ui.newMapViaDialog('Lifecycle map')
    await page.keyboard.press('Escape')
    await ui.backToLibrary()
    await page.goto('/maps')
    const row = () => page.getByRole('link', { name: /Open Lifecycle map$/ }).first()

    // rename
    await row().click({ button: 'right', position: { x: 120, y: 70 } })
    await page.getByRole('menuitem', { name: 'Rename' }).click()
    await page.getByRole('dialog').getByLabel('Name', { exact: true }).fill('Lifecycle renamed')
    await page.getByRole('button', { name: 'Rename' }).click()
    await expect(page.getByText('Lifecycle renamed').first()).toBeVisible()

    // duplicate
    await page.getByRole('link', { name: /Open Lifecycle renamed$/ }).first().click({ button: 'right', position: { x: 120, y: 70 } })
    await page.getByRole('menuitem', { name: 'Duplicate' }).click()
    await expect(page.getByText('Lifecycle renamed (copy)').first()).toBeVisible()

    // favourite
    await page.getByRole('button', { name: 'Add to Favorites' }).first().click({ force: true })
    await page.goto('/favorites')
    await expect(page.getByText(/Lifecycle renamed/).first()).toBeVisible()

    // folder + move
    await page.goto('/maps')
    await page.getByRole('button', { name: 'New folder' }).click()
    await page.getByLabel('Folder name').fill('Archive')
    await page.getByRole('button', { name: 'Create' }).click()
    await expect(page.getByRole('button', { name: /^Archive/ }).first()).toBeVisible()
    await page.getByRole('link', { name: /Open Lifecycle renamed \(copy\)$/ }).first().click({ button: 'right', position: { x: 120, y: 70 } })
    await page.getByRole('menuitem', { name: 'Move to…' }).click()
    await page.getByRole('radio', { name: 'Archive' }).click()
    await page.getByRole('button', { name: 'Move', exact: true }).click()
    await page.getByRole('button', { name: /^Archive/ }).first().click()
    await expect(page).toHaveURL(/\/maps\/folder\//)
    await expect(page.getByText('Lifecycle renamed (copy)').first()).toBeVisible()

    // sub-folder inside the folder
    await page.getByRole('button', { name: 'New folder' }).click()
    await page.getByLabel('Folder name').fill('Deeper')
    await page.getByRole('button', { name: 'Create' }).click()
    await expect(page.getByRole('button', { name: /^Deeper/ }).first()).toBeVisible()

    // trash → restore → trash → delete forever
    await page.getByRole('link', { name: /Open Lifecycle renamed \(copy\)$/ }).first().click({ button: 'right', position: { x: 120, y: 70 } })
    await page.getByRole('menuitem', { name: 'Move to Trash' }).click()
    await page.goto('/trash')
    await expect(page.getByText('Lifecycle renamed (copy)').first()).toBeVisible()
    await page.getByRole('button', { name: /Lifecycle renamed \(copy\) — actions/ }).first().click()
    await page.getByRole('menuitem', { name: 'Restore' }).click()
    await expect(page.getByText('Lifecycle renamed (copy)')).toHaveCount(0)
    await page.goto('/maps/folder/' + (await page.evaluate(() => (window as unknown as { __library: { getState: () => { folders: Array<{ id: string; name: string }> } } }).__library.getState().folders.find((f) => f.name === 'Archive')!.id)))
    await page.getByRole('link', { name: /Open Lifecycle renamed \(copy\)$/ }).first().click({ button: 'right', position: { x: 120, y: 70 } })
    await page.getByRole('menuitem', { name: 'Move to Trash' }).click()
    await page.goto('/trash')
    await page.getByRole('button', { name: /Lifecycle renamed \(copy\) — actions/ }).first().click()
    await page.getByRole('menuitem', { name: 'Delete permanently' }).click()
    await page.getByRole('button', { name: 'Delete permanently' }).click()
    await expect(page.getByText('Lifecycle renamed (copy)')).toHaveCount(0)
  })

  test('searches maps by title', async ({ page }) => {
    await page.getByPlaceholder(/search/i).fill('lisbon')
    await expect(page.getByRole('heading', { name: 'Search results' })).toBeVisible()
    await expect(page.getByText('Trip to Lisbon').first()).toBeVisible()
    await expect(page.getByText('Weekly planning')).toHaveCount(0)
    await page.getByPlaceholder(/search/i).fill('zzzz-nothing')
    await expect(page.getByText('No mind maps found')).toBeVisible()
  })

  test('toggles grid / list and sorting, and remembers the choice after a reload', async ({ page }) => {
    await page.getByRole('radio', { name: 'List view' }).click()
    await expect(page.getByRole('table')).toBeVisible()
    await page.reload()
    await expect(page.getByRole('table')).toBeVisible()
    await page.getByRole('button', { name: /Last modified/ }).click()
    await page.getByRole('menuitemradio', { name: 'Name' }).click()
    const firstTitles = await page.getByRole('table').getByRole('link').evaluateAll((els) => els.slice(0, 3).map((e) => e.getAttribute('aria-label')))
    expect([...firstTitles]).toEqual([...firstTitles].sort((a, b) => (a ?? '').localeCompare(b ?? '')))
    await page.getByRole('radio', { name: 'Grid view' }).click()
  })

  test('multi-selects maps and applies bulk actions', async ({ page }) => {
    await page.getByRole('checkbox', { name: 'Select Product launch', exact: true }).click({ force: true })
    await page.getByRole('checkbox', { name: 'Select Untitled mind map', exact: true }).click({ force: true })
    await expect(page.getByTestId('bulk-bar')).toContainText('2 selected')
    // shift-range
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('bulk-bar')).toHaveCount(0)
    await page.keyboard.press('Control+a')
    await expect(page.getByTestId('bulk-bar')).toContainText(/\d+ selected/)
    await page.keyboard.press('Escape')

    await page.getByRole('checkbox', { name: 'Select Untitled mind map', exact: true }).click({ force: true })
    await page.getByRole('button', { name: 'Duplicate' }).click()
    await expect(page.getByText('Untitled mind map (copy)').first()).toBeVisible()
    // move both the original and the copy to the trash in one go
    await page.getByRole('checkbox', { name: 'Select Untitled mind map (copy)', exact: true }).click({ force: true })
    await page.getByRole('checkbox', { name: 'Select Untitled mind map', exact: true }).click({ force: true })
    await expect(page.getByTestId('bulk-bar')).toContainText('2 selected')
    await page.getByRole('button', { name: 'Move to Trash' }).click()
    await expect(page.getByText('Untitled mind map (copy)')).toHaveCount(0)
    await page.goto('/trash')
    await page.getByRole('checkbox', { name: /Select Untitled mind map \(copy\)/ }).click({ force: true })
    await page.getByRole('button', { name: 'Restore', exact: true }).click()
    await expect(page.getByText('Untitled mind map (copy)')).toHaveCount(0)
  })

  test('creates dozens of maps without any limit and keeps them after a reload', async ({ page }) => {
    const before = await page.evaluate(() => (window as unknown as { __library: { getState: () => { maps: unknown[] } } }).__library.getState().maps.length)
    await page.evaluate(async () => {
      const lib = (window as unknown as { __library: { getState: () => { createMap: (i: { title: string; folderId: null }) => Promise<unknown> } } }).__library
      for (let i = 0; i < 60; i++) await lib.getState().createMap({ title: `Bulk ${i}`, folderId: null })
    })
    await page.reload()
    await expect.poll(() => page.evaluate(() => (window as unknown as { __library: { getState: () => { maps: unknown[] } } }).__library.getState().maps.length)).toBe(before + 60)
    await expect(page.getByText('Bulk 59').first()).toBeVisible()
    // and three more through the real dialog
    const ui = pageOf(page)
    for (const n of ['UI one', 'UI two', 'UI three']) {
      await page.goto('/maps')
      await ui.newMapViaDialog(n)
      await page.keyboard.press('Escape')
    }
    await page.goto('/maps')
    await expect(page.getByText('UI three').first()).toBeVisible()
  })
})
