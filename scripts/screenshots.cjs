/**
 * Reproducible screenshots of the running app at several resolutions.
 *
 *   npm run dev                      # in one terminal
 *   node scripts/screenshots.cjs     # in another (needs `playwright` resolvable, e.g. NODE_PATH=$(npm root -g))
 *
 * Output: docs/screenshots/<viewport>-<name>.png (or $OUT_DIR). Fails on any console error / page error.
 */
const { chromium } = require('playwright')
const path = require('node:path')

const BASE = process.env.BASE_URL || 'http://127.0.0.1:5173'
const OUT = process.env.OUT_DIR ? path.resolve(process.env.OUT_DIR) : path.join(__dirname, '..', 'docs', 'screenshots')
require('node:fs').mkdirSync(OUT, { recursive: true })
const VIEWPORTS = [
  { tag: 'desktop', width: 1440, height: 900, dpr: 1, touch: false },
  { tag: 'tablet', width: 1024, height: 768, dpr: 1, touch: false },
  { tag: 'tablet-portrait', width: 768, height: 1024, dpr: 1, touch: true },
  { tag: 'phone', width: 390, height: 844, dpr: 2, touch: true },
]

;(async () => {
  const browser = await chromium.launch()
  const errors = []
  for (const vp of VIEWPORTS) {
    const ctx = await browser.newContext({
      viewport: { width: vp.width, height: vp.height },
      deviceScaleFactor: vp.dpr,
      hasTouch: vp.touch,
      isMobile: vp.width < 700,
    })
    const p = await ctx.newPage()
    p.on('console', (m) => m.type() === 'error' && errors.push(`[${vp.tag}] ${m.text()}`))
    p.on('pageerror', (e) => errors.push(`[${vp.tag}] PAGEERROR ${e.message}`))
    const click = (loc) => (vp.touch ? loc.tap() : loc.click())
    const shot = async (name) => {
      await p.waitForTimeout(450)
      await p.screenshot({ path: path.join(OUT, `${vp.tag}-${name}.png`) })
    }
    const go = async (url, wait = 600) => {
      await p.goto(BASE + url, { waitUntil: 'networkidle' })
      await p.waitForTimeout(wait)
    }

    // ── Library ────────────────────────────────────────────────────────────────
    await go('/')
    await shot('library-home')
    if (vp.width >= 1024) {
      await go('/maps')
      await click(p.getByRole('radio', { name: 'List view' }).or(p.getByRole('button', { name: 'List view' })).first())
      await shot('library-list')
      await go('/trash')
      await shot('library-trash')
    }

    // ── Editor ─────────────────────────────────────────────────────────────────
    await go('/map/demo-product-launch', 1000)
    await shot('editor')
    await click(p.locator('.mm-node', { hasText: 'Research' }).first())
    await shot('editor-selected')

    if (vp.tag === 'desktop') {
      const tool = async (label, name) => {
        await click(p.getByRole('button', { name: label, exact: true }).last())
        await shot(name)
        await p.keyboard.press('Escape')
      }
      await tool('Style', 'menu-style')
      await tool('Actions', 'menu-actions')
      await tool('Icons & emojis', 'menu-icons')
      await tool('Layout', 'menu-layout')
      await p.keyboard.press('Escape')
      await click(p.getByRole('button', { name: 'Themes', exact: true }))
      await shot('menu-themes')
      await p.keyboard.press('Escape')
      await click(p.getByRole('button', { name: 'Export', exact: true }))
      await shot('dialog-export')
      await p.keyboard.press('Escape')
      await click(p.getByRole('radio', { name: /Outline/ }).or(p.getByRole('button', { name: /Outline/ })).first())
      await shot('outline-view')
      await click(p.getByRole('radio', { name: /Map View/ }).or(p.getByRole('button', { name: /Map View/ })).first())
      await click(p.getByRole('button', { name: 'Present', exact: true }))
      await shot('presentation')
      await p.keyboard.press('Escape')

      // ── Step 2 features (not part of the step-1 baseline) ──────────────────────
      await go('/map/demo-product-launch', 1000)
      const nodeBox = async (t) => (await p.locator('.mm-node', { hasText: t }).first().boundingBox())
      await p.evaluate(() => {
        const s = window.__editor.getState()
        const id = (t) => {
          const n = Object.values(s.map.nodes).find((x) => x.text === t)
          if (!n) throw new Error(`topic "${t}" not found; have: ${Object.values(s.map.nodes).map((x) => x.text).slice(0, 12).join(' | ')}`)
          return n.id
        }
        const cid = s.addConnection(id('Pricing'), id('Brand story'))
        window.__editor.getState().addBoundary([id('Marketing')])
        window.__editor.getState().updateConnection(cid, { label: 'inspires', style: { dash: 'dashed' } })
        window.__editor.getState().select(null)
      })
      await shot('feature-connection-boundary')
      await click(p.locator('.mm-node', { hasText: 'Salaries' }).first())
      await p.locator('.mm-node', { hasText: 'Tools' }).first().click({ modifiers: ['Shift'] })
      await shot('feature-multi-select')
      const ev = await nodeBox('Events')
      const rm = await nodeBox('Roadmap')
      await p.mouse.move(ev.x + ev.width / 2, ev.y + ev.height / 2)
      await p.mouse.down()
      await p.mouse.move(ev.x + ev.width / 2 + 20, ev.y + ev.height / 2 + 20, { steps: 4 })
      await p.mouse.move(rm.x + rm.width / 2, rm.y + rm.height / 2, { steps: 12 })
      await p.waitForTimeout(150)
      await shot('feature-drag-and-drop')
      await p.mouse.up()
      await p.evaluate(() => window.__editor.getState().setLayout('org'))
      await p.waitForTimeout(900)
      await shot('feature-org-layout')

      await go('/')
      await click(p.getByRole('checkbox', { name: 'Select Product launch', exact: true }).first())
      await click(p.getByRole('checkbox', { name: 'Select Weekly planning', exact: true }).first())
      await shot('library-bulk-selection')
      await p.keyboard.press('Escape')
      await click(p.getByRole('button', { name: /^New/ }).first())
      await click(p.getByRole('menuitem', { name: 'Mind map' }))
      await shot('dialog-new-map-templates')
      await p.keyboard.press('Escape')
      await click(p.getByRole('button', { name: /Saved on this device/ }))
      await shot('dialog-your-data')
    }
    await ctx.close()
  }
  await browser.close()
  if (errors.length) {
    console.error('Console errors:\n' + errors.join('\n'))
    process.exit(1)
  }
  console.log(`Screenshots written to ${path.relative(process.cwd(), OUT) || '.'} — no console errors.`)
})()
