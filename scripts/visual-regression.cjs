/**
 * Visual regression check against the step-1 reference screenshots (tests/visual/baseline).
 *
 *   npm run dev                              # dev server on :5173
 *   NODE_PATH=$(npm root -g) npm run visual  # captures tests/visual/current and diffs it
 *
 * Every capture is compared pixel by pixel (pixelmatch). Screens that changed on purpose in step 2
 * (new menu entries, new export formats, the save-status indicator…) are listed in EXPECTED with the
 * reason; anything else above THRESHOLD fails the run. Diff images go to tests/visual/diff.
 */
const { execFileSync } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')
const { PNG } = require('pngjs')
const pixelmatch = require('pixelmatch').default ?? require('pixelmatch')

const ROOT = path.join(__dirname, '..')
const BASE = path.join(ROOT, 'tests', 'visual', 'baseline')
const CUR = path.join(ROOT, 'tests', 'visual', 'current')
const DIFF = path.join(ROOT, 'tests', 'visual', 'diff')
const THRESHOLD = 0.002 // 0.2 % of pixels

/** Screens that differ on purpose in step 2. */
const EXPECTED = {
  'menu-style': 'Style menu gained border width, connection line and multi-selection hint',
  'menu-actions': 'Actions menu now lists clipboard, move, select, connect and boundary actions',
  'menu-layout': 'Layout menu gained List and Manual',
  'dialog-export': 'Export dialog lists 8 formats and an option for collapsed branches',
  'library-home': 'Home gained a Templates section (below the fold on small screens)',
}
/** Regions (fractions of the image) hidden before comparing: the save-status indicator is new in step 2. */
const MASKS = { editor: [{ x: 0, y: 0.94, w: 0.18, h: 0.06 }] }

fs.rmSync(CUR, { recursive: true, force: true })
fs.rmSync(DIFF, { recursive: true, force: true })
fs.mkdirSync(DIFF, { recursive: true })
execFileSync('node', [path.join(__dirname, 'screenshots.cjs')], { stdio: 'inherit', env: { ...process.env, OUT_DIR: CUR } })

const read = (f) => PNG.sync.read(fs.readFileSync(f))
let failed = 0
const rows = []
for (const file of fs.readdirSync(BASE).filter((f) => f.endsWith('.png')).sort()) {
  const cur = path.join(CUR, file)
  if (!fs.existsSync(cur)) {
    rows.push([file, 'missing', '', ''])
    failed++
    continue
  }
  const a = read(path.join(BASE, file))
  const b = read(cur)
  if (a.width !== b.width || a.height !== b.height) {
    rows.push([file, 'size', `${a.width}x${a.height} → ${b.width}x${b.height}`, ''])
    failed++
    continue
  }
  const name = file.replace(/^(desktop|tablet-portrait|tablet|phone)-/, '').replace(/\.png$/, '')
  for (const m of MASKS[name.replace(/-selected$/, '')] ?? []) {
    for (const img of [a, b]) {
      for (let y = Math.floor(m.y * img.height); y < Math.min(img.height, Math.ceil((m.y + m.h) * img.height)); y++)
        for (let x = Math.floor(m.x * img.width); x < Math.min(img.width, Math.ceil((m.x + m.w) * img.width)); x++) {
          const i = (y * img.width + x) * 4
          img.data[i] = img.data[i + 1] = img.data[i + 2] = 255
          img.data[i + 3] = 255
        }
    }
  }
  const diff = new PNG({ width: a.width, height: a.height })
  const n = pixelmatch(a.data, b.data, diff.data, a.width, a.height, { threshold: 0.12 })
  const ratio = n / (a.width * a.height)
  const expected = EXPECTED[name]
  const ok = ratio <= THRESHOLD
  if (!ok) fs.writeFileSync(path.join(DIFF, file), PNG.sync.write(diff))
  if (!ok && !expected) failed++
  rows.push([file, ok ? 'same' : expected ? 'changed (expected)' : 'CHANGED', `${(ratio * 100).toFixed(3)} %`, ok ? '' : (expected ?? 'unexpected')])
}
const w = Math.max(...rows.map((r) => r[0].length))
for (const r of rows) console.log(`${r[0].padEnd(w)}  ${r[1].padEnd(18)} ${r[2].padStart(9)}  ${r[3]}`)
console.log(failed ? `\n${failed} unexpected visual difference(s) — see tests/visual/diff` : '\nNo unexpected visual regression against the step-1 reference.')
process.exit(failed ? 1 : 0)
