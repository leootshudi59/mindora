import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { centerOf, drag, editorState, openMap, topic, waitSaved } from './helpers'

const panel = (page: Page) => page.getByRole('complementary', { name: 'Person' })

async function newFamilyTree(page: Page) {
  await page.goto('/')
  await page.getByRole('button', { name: /^New/ }).first().click()
  await page.getByRole('menuitem', { name: 'Family tree' }).click()
  await page.getByRole('dialog').getByLabel('Name', { exact: true }).fill('My family')
  await page.getByRole('button', { name: 'Create' }).click()
  await expect(topic(page, 'Grandfather')).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(500)
}
const person = async (page: Page, name: string) => Object.values((await editorState(page)).map.nodes).find((n) => n.text === name) as (Record<string, unknown> & { id: string; parentId: string; coParentId?: string }) | undefined

test.describe('Family tree', () => {
  test('clicking a person opens their details: née, years and places of birth and death', async ({ page }) => {
    await newFamilyTree(page)
    await expect(panel(page)).toHaveCount(0)
    await topic(page, 'Grandmother').click()
    await expect(panel(page)).toContainText('Spouse of Grandfather')
    await panel(page).getByLabel('Name', { exact: true }).fill('Jeanne Dupont')
    await panel(page).getByLabel(/^Née/).fill('Martin')
    await panel(page).getByLabel('Year of birth').fill('1923')
    await panel(page).getByLabel('Place of birth').fill('Lyon')
    await panel(page).getByLabel('Year of death').fill('19x98') // only digits are kept
    await panel(page).getByLabel('Place of death').fill('Paris')
    const box = page.locator('.mm-node', { hasText: 'Jeanne Dupont' })
    await expect(box).toContainText('née Martin')
    await expect(box).toContainText('° 1923, Lyon')
    await expect(box).toContainText('† 1998, Paris')

    // an impossible date is pointed out
    await panel(page).getByLabel('Year of death').fill('1900')
    await expect(panel(page).getByRole('alert')).toContainText('before the year of birth')
    await panel(page).getByLabel('Year of death').fill('1998')
    await expect(panel(page).getByRole('alert')).toHaveCount(0)

    await waitSaved(page)
    const id = (await editorState(page)).map.id
    await page.reload()
    await openMap(page, id)
    await expect(page.locator('.mm-node', { hasText: 'Jeanne Dupont' })).toContainText('° 1923, Lyon')
  })

  test('everyone stays reachable next to the open panel', async ({ page }) => {
    await newFamilyTree(page)
    for (const name of ['Grandfather', 'Aunt by marriage', 'Cousin', 'Uncle', 'Aunt', 'Me', 'Sister', 'Mother', 'Father', 'Grandmother']) {
      await topic(page, name).click({ timeout: 5000 })
      await expect(panel(page).getByLabel('Name', { exact: true })).toHaveValue(name)
      // longer details widen the boxes and the tree with them
      await panel(page).getByLabel('Place of birth').fill('Saint-Germain-en-Laye')
    }
  })

  test('builds a family from the panel: child, spouse, second marriage, ancestors — all undoable', async ({ page }) => {
    await newFamilyTree(page)
    const start = await page.locator('.mm-node').count()
    await topic(page, 'Aunt').click()
    await panel(page).getByRole('button', { name: 'Add spouse' }).click()
    await page.keyboard.type('Husband')
    await expect(topic(page, 'Husband')).toBeVisible()
    await panel(page).getByRole('button', { name: 'Add child' }).click()
    await page.keyboard.type('Niece')
    const niece = (await person(page, 'Niece'))!
    expect(niece.parentId).toBe((await person(page, 'Aunt'))!.id)
    expect(niece.coParentId).toBe((await person(page, 'Husband'))!.id)

    await topic(page, 'Grandfather').click()
    await panel(page).getByRole('button', { name: 'Add parent' }).click()
    await page.keyboard.type('Ancestor')
    let s = await editorState(page)
    expect(s.map.nodes[s.map.rootId]!.text).toBe('Ancestor')
    await page.mouse.click(300, 700)
    for (let i = 0; i < 6; i++) await page.keyboard.press('Control+z') // three people, each added then named
    s = await editorState(page)
    expect(s.map.nodes[s.map.rootId]!.text).toBe('Grandfather')
    await expect(page.locator('.mm-node')).toHaveCount(start)
  })

  test('deleting a spouse keeps the children; the other parent can be corrected', async ({ page }) => {
    await newFamilyTree(page)
    await topic(page, 'Father').click()
    await panel(page).getByRole('button', { name: 'Add spouse' }).click()
    await page.keyboard.type('Second wife')
    await topic(page, 'Sister').click()
    await expect(panel(page)).toContainText('Child of Father and Mother')
    await panel(page).getByLabel('Other parent').selectOption({ label: 'Second wife' })
    await expect(panel(page)).toContainText('Child of Father and Second wife')
    await topic(page, 'Mother').click()
    await page.keyboard.press('Delete')
    await expect(topic(page, 'Mother')).toHaveCount(0)
    await expect(topic(page, 'Me')).toBeVisible()
    await topic(page, 'Me').click()
    await expect(panel(page).getByLabel('Other parent')).toHaveValue('')
  })

  test('keyboard, drag and drop and naming on the box work like in any map', async ({ page }) => {
    await newFamilyTree(page)
    await topic(page, 'Cousin').click()
    await page.keyboard.press('Enter')
    await page.keyboard.type('Little cousin')
    await page.keyboard.press('Enter')
    expect((await person(page, 'Little cousin'))!.parentId).toBe((await person(page, 'Uncle'))!.id)
    await page.keyboard.press('ArrowUp')
    await page.keyboard.press('ArrowRight')
    await expect(panel(page)).toContainText('Spouse of Uncle')
    await page.keyboard.press('Escape')
    await expect(panel(page)).toHaveCount(0)
    // dropped on a spouse: a child of that couple
    const from = await centerOf(topic(page, 'Little cousin'))
    const to = await centerOf(topic(page, 'Mother'))
    await drag(page, from, to)
    expect((await person(page, 'Little cousin'))!.parentId).toBe((await person(page, 'Father'))!.id)
    // a new person can be left unnamed by going straight to the details
    await topic(page, 'Me').click()
    await page.keyboard.press('Tab')
    await panel(page).getByLabel('Year of birth').click()
    await page.keyboard.type('2020')
    await expect(page.locator('.mm-node', { hasText: 'Unnamed' })).toContainText('° 2020')
    // there is only one layout: no Layout button
    await expect(page.getByRole('button', { name: 'Layout', exact: true })).toHaveCount(0)
  })

  test('details appear in the outline, the search and the exports', async ({ page }) => {
    await newFamilyTree(page)
    await topic(page, 'Mother').click()
    await panel(page).getByLabel(/^Née/).fill('Lefèvre')
    await page.keyboard.press('Escape')
    await page.mouse.click(300, 700)
    await page.getByRole('button', { name: 'Export', exact: true }).click()
    await page.locator('[data-format="svg"]').click()
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download' }).click()])
    expect((await readFile((await dl.path())!)).toString('utf8')).toContain('née Lefèvre')
    await page.keyboard.press('Control+f')
    await page.getByPlaceholder(/search/i).first().fill('lefèvre')
    await expect(page.locator('.mm-node[data-match-active="true"]')).toContainText('Mother')
    await page.keyboard.press('Escape')
    await page.getByRole('radio', { name: 'Outline View' }).click()
    await expect(page.getByTestId('outline')).toContainText('née Lefèvre')
  })
})

test.describe('Family tree on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  test('the details open at the bottom and the person stays visible', async ({ page }) => {
    await page.goto('/')
    await page.getByRole('button', { name: /^New/ }).first().tap()
    await page.getByRole('menuitem', { name: 'Family tree' }).tap()
    await page.getByRole('button', { name: 'Create' }).tap()
    await expect(topic(page, 'Me')).toBeVisible()
    await page.waitForTimeout(700)
    await topic(page, 'Me').tap()
    await expect(panel(page)).toBeVisible()
    await page.waitForTimeout(800)
    const p = (await panel(page).boundingBox())!
    const me = (await topic(page, 'Me').boundingBox())!
    expect(me.y + me.height).toBeLessThanOrEqual(p.y)
    expect(p.x).toBeGreaterThanOrEqual(0)
    expect(p.x + p.width).toBeLessThanOrEqual(390)
    await page.screenshot({ path: 'test-results/family-phone.png' })
  })
})
