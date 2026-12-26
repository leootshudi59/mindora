# DESIGN_REFERENCE — Mindora vs. MindMeister

Mindora (step 1) is a free, local-first mind-mapping app whose UI follows MindMeister's graphic language and ergonomics.
This document records **what the reproduction is based on, what was measured, what was estimated, and where it still
differs** from the reference. It is deliberately blunt about the limits of the source material.

> Mindora is an independent project. It uses no MindMeister code, logo, icons or assets: the logo, the demo content,
> the icon set (Lucide) and the font (Figtree, SIL OFL) are all original or openly licensed.

---

## 1. Reference access — what could and could not be consulted

| Reference | Result |
| --- | --- |
| `mindmeister.com` public homepage | **Read.** Computed styles and CSS custom properties were extracted (see §2). |
| Support article "Explore the Map Editor" | **Not read — HTTP 403** (automated requests are refused). |
| Support article "Find your way around Home and My library" | **Not read — HTTP 403.** |
| Support article "Customize Appearance" | **Not read — HTTP 403.** |
| Support article "Customize Layout" | **Not read — HTTP 403.** |
| Screenshots in the repository | **None** — the repository was empty at the start of the task. |
| MindMeister editor / library UI | **Not inspected** — both sit behind a login. |

The four support pages answered 403 both to a plain HTTP client and to the page-fetching helper. A further attempt to
look at the refused response was blocked by the environment's safety check. **No workaround was attempted**: the pages
were not loaded through a headless browser and no help-centre API or cache was used. Access control was respected.

**Consequence.** Everything about the *editor* and *library* screens (layout of the controls, menu contents, node
styling, branch geometry, empty states) is reconstructed from (a) the written brief, (b) the homepage's design
language, and (c) general knowledge of mind-mapping tools. It is a faithful *interpretation*, not a pixel-level copy.
**To close this gap, paste the text of the four articles or add screenshots of the real editor/library to the repo**;
the tokens in `src/styles/tokens.css` and the engine in `src/features/editor/engine/` are built to be re-tuned from them.

---

## 2. Measured vs. estimated design tokens

Every token in `src/styles/tokens.css` is tagged **[M]** (measured on the public homepage) or **[E]** (estimated).
No gradients, glassmorphism or shadows heavier than a soft elevation are used anywhere, as required.

### Measured on the homepage [M]
- **Typeface:** Figtree (variable) — bundled locally via `@fontsource-variable/figtree`; base size 16px.
- **Brand blue** `#1a40ff` (primary buttons, links, selection), hover `#163ad9`, pressed `#0024d6`; tints `#f0f5ff` / `#e0ebff`.
- **Focus ring** derived from `hsl(230 100% 55%)`.
- **Ink** `#1f1e30`; secondary text `#5e5e77`; muted `#8686a7`.
- **Surfaces / dividers** `#ffffff`, `#f4f4fb` (hover), `#e9e9f6` (pressed, borders).
- **Radius** 8px (`--radius: .5rem`; buttons 8px). **Control height** 36px. **Desktop nav height** 64px (4rem).

### Estimated [E]
- Editor canvas background `#f7f7fc`, strong border `#d3d3e6`, scrim, placeholder/disabled grey, danger red.
- Sidebar width (248px), floating-panel shadows, menu paddings and row heights, toolbar sizes.
- All **mind-map geometry**: node paddings, font sizes per depth, branch widths and taper, level spacing, collapse
  badge, "+" / "−" handles, selection outline.
- The seven **themes** (Classic, Vivid, Ocean, Forest, Sunset, Mono, Night) and the 8-colour branch palette.
- The **icon set** (Lucide, 1.75px stroke) — MindMeister uses its own set.

---

## 3. What was built, against the brief

**Library** — Home (new-map tile, Recent, Favorites), Recents, Favorites, Mind maps (+ nested folders and breadcrumb),
Trash; grid / list toggle, sort, search with result and empty states; "New" menu; card/row context menu (Open, Rename,
Duplicate, Move to…, Favorite, Move to Trash; Restore / Delete permanently in Trash); SVG previews rendered by the same
engine as the editor; relative "last modified" dates; create / rename / move / confirm dialogs. Data lives in
IndexedDB (Dexie) and is seeded once with demo content.

**Editor** — full-bleed canvas; top-left back + editable title + map menu + Themes + Layout + Search; top-right
Undo / Redo / History / Export / Present; bottom-right Map View ↔ Outline View, Focus Mode, zoom −/+, %, recenter, fit;
floating toolbar next to the selected topic (Style, Actions, Icons & emojis, Layout, More). Demo map "Product launch":
central topic, six coloured main branches, three to four levels, tapered curved SVG connections, selected / hover /
editing states, collapsed branches with child-count badges. Four layouts (Map, Right, Left, Org chart).
Real behaviour behind the UI: add child/sibling, edit in place, indent/outdent, delete, duplicate, collapse, keyboard
keyboard navigation, undo/redo timeline, autosave, PNG / SVG / Markdown / text / JSON export, outline editing,
presentation mode, search.

**Responsive** — see §4.

**Out of scope, intentionally absent:** images/media (`src/features/media/` is an empty placeholder for step 2),
payments, subscriptions, AI, real-time collaboration, whiteboards. No Upgrade / Premium / Pricing UI, no card limits.

---

## 4. Screenshots and viewports

Generated by `scripts/screenshots.cjs` (Playwright / Chromium) into `docs/screenshots/`; the script exits non-zero on any
console error.

| Viewport | Device class | Files |
| --- | --- | --- |
| 1440×900 | desktop | `desktop-*` (library, list, trash, editor, selection + toolbar, Style / Actions / Icons / Layout / Themes menus, Export dialog, Outline, Presentation) |
| 1024×768 | small laptop / tablet landscape | `tablet-*` |
| 768×1024 (touch) | tablet portrait | `tablet-portrait-*` |
| 390×844 @2x (touch) | phone | `phone-*` |

Responsive behaviour: the library sidebar becomes a drawer below 1024px; the editor's top controls split into two rows on
phones; popovers turn into bottom sheets and dialogs into sheets on phones; the floating toolbar is clamped inside the
viewport; two-finger pinch zoom and one-finger pan on touch; hover-only affordances (card star / "…") are always visible
on touch devices.

---

## 5. Known graphic gaps (honest list)

1. **No side-by-side comparison with the real editor was possible** (login wall, support articles refused, no
   screenshots supplied). All comparison was against the homepage design language and the written brief.
2. **Editor chrome is reconstructed.** Control grouping and positions follow the brief; exact paddings, shadows, icon
   shapes and tooltip styling are estimates.
3. **Branch geometry is an approximation.** The tapered Bézier branches, node padding and font scale give the right
   *kind* of mind-map look but have not been tuned against MindMeister's actual curves.
4. **Icons differ.** Lucide is used throughout; MindMeister's glyphs have a different weight and drawing.
5. **Menu contents are inferred** (Style, Actions, Icons & emojis, Layout, More); labels and ordering may not match.
6. **Themes are not MindMeister's themes** — same idea (colour sets for branches/background), different palettes.
7. ~~PNG / SVG export did not draw Lucide icons~~ — **fixed in step 2**: exports now include icons, emojis, note / link marks,
   boundaries, cross connections and floating topics, for the whole map.
8. **Org-chart layout on very wide maps** fits to a low zoom (~28% on the demo map) because the tree is naturally wide.
9. **English-only UI**; no localisation layer.
10. **Browser coverage:** verified in Chromium only (Playwright). Safari / Firefox not exercised.
11. **Accessibility** is reasonable (roles, labels, focus-visible tooltips, keyboard flows) but not audited.
12. ~~No drag-and-drop~~ — **done in step 2** (re-parent, re-order, free placement in Manual layout, floating topics).

---

## 6. Step 2 addendum — behaviour added, look unchanged

Step 2 made every V1 function work. **The art direction of step 1 was not touched**: same tokens, colours, typography,
spacing and components. The mind-map renderer was rebuilt (a new layout engine with six layouts, floating topics and
per-branch layouts) but produces *the same picture* for the same data.

**Visual-regression result** (`npm run visual`, step-1 screenshots as baseline, 23 screens at 1440×900, 1024×768,
768×1024 and 390×844): library, trash, editor, selected topic + toolbar, outline, presentation, themes, tablet and phone screens
are identical to the pixel (≤ 0.05 % of pixels). Only screens whose *content* grew changed, as intended: the Style, Actions
and Layout menus (new entries), the Export dialog (8 formats) and Home (a Templates row below the fold).

New visual elements, all built from existing tokens and components:

| Element | Where | Notes |
| --- | --- | --- |
| Selection checkbox | bottom-left of a card's preview / on a list row | hidden until hover or while something is selected |
| Bulk bar | bottom-centre of the library | `mm-float` surface, same buttons as the rest of the app |
| Template tiles | Home, *New mind map* dialog | same card as maps, with a live preview |
| Save-status text | bottom-left of the editor | 12 px muted text that fades out; turns into a floating "Not saved · Retry" pill on error |
| Connection / boundary toolbars | above the selected link or frame | same `mm-toolbar` as the topic toolbar |
| Notes and link marks | end of a topic | 14 px Lucide glyphs at 72 % opacity |
| Drop indicator | while dragging | brand-blue ring (on a topic) or 4 px bar (between topics) |
| Person (family tree) | canvas | white 10 px-radius box with the branch-colour border of the org chart; name 15/600, facts 12/500 at 72 % opacity |
| Person panel | top-right of the editor, bottom on phones | `mm-float` surface, existing text fields and ghost buttons; not modal |
| Boundaries, connections | canvas | dashed 7/6 frame at 7 % fill; 2 px arrowed link in ink-2 |

### Honest gaps that remain
1. **Keyboard shortcuts**: the MindMeister article given in the brief also answered HTTP 403, so it was not consulted and
   not worked around. Shortcuts follow the specification's list plus mind-mapping conventions; the choices that have no
   reference (`Ctrl/⌘ K`, `Alt N`, `Alt ↑ ↓`, `Shift Tab`) are Mindora's own.
2. **Cross connections, boundaries, List layout and the connection styles** have no MindMeister reference at all (no access to the
   editor): they are original, modest interpretations in the existing visual language.
3. Everything listed in §5 still applies (estimated paddings and curves, Lucide icons, inferred menu contents, English-only UI).
4. **Templates** are original content, not MindMeister's.
5. **Family trees** have no MindMeister reference: the layout, the person box and its panel are Mindora's own, in the existing style.

## 7. Where to tune the look

- Colours, radii, sizes, type, motion, z-index → `src/styles/tokens.css` (+ `tokens.ts` for JS-side values).
- Mind-map geometry and themes → `src/features/editor/engine/` (`themes.ts`, `layout.ts`, `paths.ts`, `measure.ts`).
- Node and edge rendering → `src/features/editor/NodeView.tsx`, `MapView.tsx`, `src/styles/editor.css`.
- Reusable primitives (Button, IconButton, Popover, Menu, Dialog, Tooltip, SegmentedControl…) → `src/components/`.
