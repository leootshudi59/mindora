/**
 * Reproducible screenshots of the running app at several resolutions.
 *
 *   npm run dev                      # in one terminal
 *   node scripts/screenshots.cjs     # in another (needs `playwright` resolvable, e.g. NODE_PATH=$(npm root -g))
 *
 * Output: docs/screenshots/<viewport>-<name>.png. Fails on any console error / page error.
 */
const { chromium } = require('playwright')
const path = require('node:path')

const BASE = process.env.BASE_URL || 'http://127.0.0.1:5173'
const OUT = path.join(__dirname, '..', 'docs', 'screenshots')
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
    }
    await ctx.close()
  }
  await browser.close()
  if (errors.length) {
    console.error('Console errors:\n' + errors.join('\n'))
    process.exit(1)
  }
  console.log('Screenshots written to docs/screenshots — no console errors.')
})()
