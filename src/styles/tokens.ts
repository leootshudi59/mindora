/**
 * JS-side design tokens. CSS tokens live in `tokens.css`; this file only holds
 * values that JavaScript needs (SVG rendering, layout maths, themes, export).
 * Keep numbers here in sync with `editor.css`.
 */

/** Z-index scale — mirrors the `--mm-z-*` CSS variables. */
export const zIndex = {
  canvas: 0,
  nodes: 1,
  controls: 10,
  toolbar: 20,
  panel: 25,
  dropdown: 30,
  modal: 40,
  tooltip: 50,
  toast: 60,
} as const

export const breakpoints = {
  /** below → phone layout */
  sm: 640,
  /** below → tablet layout */
  lg: 1024,
} as const

/**
 * Branch palette measured on the MindMeister homepage hero
 * (#8427ee, #00adff, #2ecf00, #f19d00, #f7610a, #2e2eee) completed with the
 * teal / magenta stops found in its stylesheet.
 */
export const branchPalette = [
  '#8427ee', // violet
  '#00adff', // sky
  '#2ecf00', // green
  '#f19d00', // gold
  '#f7610a', // orange
  '#ea3ebf', // magenta
  '#00a5a5', // teal
  '#2e2eee', // indigo
] as const

/** Swatches offered by the Style menu. */
export const swatches = [
  '#1f1e30', '#5e5e77', '#8686a7', '#ffffff',
  '#e0243b', '#f7610a', '#f19d00', '#2ecf00',
  '#00a5a5', '#00adff', '#1a40ff', '#8427ee',
  '#ea3ebf', '#fedcf6', '#e0ebff', '#fff3c4',
] as const

/** Geometry of the mind-map renderer (px at 100 % zoom). */
/** family tree: the line and the rings of a married couple */
export const marriageColor = { light: '#c08a00', dark: '#ffd166' } as const

export const nodeMetrics = {
  root: { font: 20, weight: 700, padX: 26, padY: 14, maxWidth: 260, radius: 28 },
  main: { font: 16, weight: 600, padX: 16, padY: 9, maxWidth: 240, radius: 10 },
  sub: { font: 14, weight: 500, padX: 6, padY: 6, maxWidth: 220, radius: 6 },
  /** a person of a family tree: the name, then smaller lines for the facts */
  person: { font: 15, weight: 600, padX: 16, padY: 10, minWidth: 132, minHeight: 48, maxWidth: 240, radius: 10, detailFont: 12, detailWeight: 500, detailLine: 16 },
  lineHeight: 1.3,
  /** horizontal distance parent → child */
  gapX: { root: 76, main: 52, sub: 40 },
  /** vertical distance between siblings */
  gapY: { root: 22, main: 14, sub: 6 },
  /** stroke widths of the tapered / constant branches */
  branch: { rootStart: 11, rootEnd: 3.5, mainStart: 5, mainEnd: 2.5, sub: 2 },
  iconSize: 18,
} as const
