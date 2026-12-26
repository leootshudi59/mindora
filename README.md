# Mindora

A free mind-mapping app that runs entirely in your browser — **no account, no server, no subscription, no limits**.
Its interface follows MindMeister's graphic language and ergonomics (see [`DESIGN_REFERENCE.md`](./DESIGN_REFERENCE.md)
for what was measured, what was estimated, and the known gaps).

**Status: V1 (step 2).** The complete create-and-manage workflow works: engine, layouts, drag-and-drop, history, library,
import/export, persistence. Images, sharing, AI and real-time collaboration are **not** part of V1.

- Everything is stored on your device (IndexedDB). Nothing is ever uploaded.
- No paywall of any kind: unlimited maps, unlimited topics, every export free.
- The only limits are the real ones of your browser and device (storage quota, memory).

## Getting started

```bash
npm install
npm run dev          # http://localhost:5173
```

Open `/map/demo-product-launch` for the demo map. Create your own from **New → Mind map** (blank or from a template)
or **New → Family tree**.

| Script | What it does |
| --- | --- |
| `npm run dev` | Vite dev server |
| `npm run build` | Type-check (`tsc -b`) and production build into `dist/` |
| `npm run preview` | Serve the production build |
| `npm run typecheck` | Type-check only |
| `npm run lint` | [oxlint](https://oxc.rs) on `src`, `tests`, `scripts` (zero warnings allowed) |
| `npm test` | Unit tests (Vitest) |
| `npm run test:e2e` | End-to-end tests (Playwright) — starts / reuses the dev server on :5173 |
| `npm run visual` | Pixel comparison with the step-1 reference screenshots |

End-to-end tests need a Chromium: run `npx playwright install chromium` once, or point `PW_CHROMIUM` to an existing binary
(`PW_CHROMIUM=/path/to/chromium npm run test:e2e`).

## Using it

### Library
Home, Recents, Favorites, **Mind maps** (nested folders), Trash. Grid or list view, sorting, search, favourites, rename,
duplicate, move (maps **and** folders), trash / restore / delete permanently. Tick the checkbox of a card (or press
`Ctrl/⌘ + A`, `Shift`-click for a range) to act on several maps at once: move, favourite, duplicate, export, trash.
Five **templates** — brainstorming, project plan, note-taking, organisation chart, family tree — are one click away on Home and in
the *New mind map* dialog. **Saved on this device** (bottom of the sidebar) opens *Your data*: full backup, restore and import.

### Editor
- **Topics**: Tab (child), Enter (sibling), ⇧Enter (sibling above), double-click or F2 to edit, ⇧Enter for a new line,
  Space to collapse / expand, double-click the background for a **floating topic**.
- **Drag & drop**: drop a branch on a topic to re-parent it, near a topic's edge or between two topics to re-order. The whole
  branch moves with its descendants; circular moves are impossible; the central topic can't be moved or deleted.
- **Selection**: click, `Shift`-click, `Shift`-drag a rectangle, `Ctrl/⌘ + A`; styles and actions apply to all selected topics.
- **Layouts** (top-left *Layout* button, or the floating toolbar for **one branch only**): Map, Right, Left, Org chart, List,
  Manual. Switching never deletes anything — manual positions stay in the file.
- **Cross connections**: `Alt + C` (or *Actions → Connect*), then click another topic. They can be selected, reshaped
  (drag the handle), labelled, coloured, dashed, given arrows, reversed and deleted.
- **Boundaries** around branches (*Actions → Add boundary*), **notes** (`Alt + N`), **hyperlinks** (`Ctrl/⌘ + K`), icons and emojis.
- **Images**: the *Image* button of the floating toolbar, `Ctrl/⌘ + V` with a picture in the clipboard, or files dropped on a topic (on the
  background, they become floating topics). An image sits above the text of its topic, or stands alone; drag its corner or pick
  Small / Medium / Large to resize it, add a description, replace or remove it. In a family tree it is the photo of the person. One image per topic: another
  one pasted or dropped on it becomes a child (in a family tree, it replaces the photo). Images never leave the device; large photos are reduced to 1600 px and lose their metadata (location included).
- **Style** (floating toolbar): shape, fill, text colour, border colour and width, branch colour, connection colour /
  thickness / shape / dashes, font size, bold, italic, reset. Seven themes in the top-left *Themes* button.
- **Family trees** (*New → Family tree*): one row per generation, couples side by side, children hanging from the marriage line
  of their two parents. **Click a person** to open their details: name, sex (♂ / ♀ after the name), maiden name (*née …*), year and place of birth, year and
  place of death — all optional, shown in the box as you type. *This is me* marks one person of the tree with a **Me** tag. *Married to …*
  records a marriage with its date (free text: a year or a full date) and place, shown as *⚭ 1998, Lille*; a married couple has a gold line with two rings,
  any other couple keeps the plain line. *Divorced* (or *Separated*, for a couple that was not married) takes a date as well (*div. 2003*) and strikes the line through. The same panel adds a spouse, a child or a parent (also
  above someone who married in, up through their own ancestors) and says who
  the *other parent* is after a remarriage. **Blended families**: anyone can have several unions, including someone who married in —
  *Spouse* on a person always adds a spouse to that person, *Add child with …* picks the couple, and *Parents* gives a child to another couple. Deleting a spouse never deletes the children. When lines would cross, people
  are drawn in another order (siblings, side of a spouse, side of a family) to cross as little as possible; otherwise your order is kept. The kind of project is chosen at
  creation: a family tree has a single layout and can't be turned into another kind of map (or the reverse).
- **Views**: Map View ⇄ Outline View (an editable indented list, live-synchronised), Focus Mode, Presentation Mode, search
  (topics, notes **and** the details of a person), *Show levels* (1, 2, 3… all).
- **History**: unlimited undo / redo; continuous operations (typing, font-size steps, nudging…) merge into one step.
  *Save a version* stores a named, restorable version of the map; automatic versions are kept too.

### Keyboard shortcuts
`Ctrl` on Windows / Linux, `⌘` on macOS (`Alt` = `⌥`). The full list is in the app: `Ctrl/⌘ + /`.

| Topics | | Selection & clipboard | |
| --- | --- | --- | --- |
| Add child | `Tab` · `Insert` | Select all | `Ctrl/⌘ A` |
| Add sibling | `Enter` | Add to selection | `Shift`+click |
| Sibling above / new line while editing | `Shift Enter` | Rectangle select | `Shift`+drag |
| Edit | `F2` · double-click | Copy · cut · paste | `Ctrl/⌘ C · X · V` |
| Collapse / expand | `Space` | Duplicate | `Ctrl/⌘ D` |
| Delete | `Del` · `Backspace` | Navigate | arrow keys |
| Move out one level | `Shift Tab` | Escape (edit, menu, connect mode, selection) | `Esc` |
| Move up / down | `Alt ↑ ↓` | **Format** | |
| **History** | | Bold · italic | `Ctrl/⌘ B · I` |
| Undo | `Ctrl/⌘ Z` | Connection | `Alt C` |
| Redo | `Ctrl/⌘ Y` · `Ctrl/⌘ ⇧ Z` | Link · note | `Ctrl/⌘ K` · `Alt N` |
| **View** | | Zoom in / out · 100 % | `+` `−` · `0` |
| Search | `Ctrl/⌘ F` | Zoom at the pointer | mouse wheel · pinch |

Shortcuts never fire while you type: inside a topic, a dialog or any text field the keys are plain characters. On macOS the
letter shortcuts that use `⌥` are matched on the physical key, so `⌥ C` works although it types "ç".

> The MindMeister keyboard-shortcut article could not be consulted (HTTP 403, see *DESIGN_REFERENCE.md*). The shortcuts
> above implement the list of the specification plus common mind-mapping conventions; `Ctrl/⌘ K`, `Alt N`, `Alt ↑ ↓`,
> `Shift Tab` and `Home` are Mindora's own choices where no reference was available.

## Import, export, backup

All formats are produced in the browser, for free, with no limit.

| Export | Notes |
| --- | --- |
| PNG · SVG · PDF | The **whole** map, however far it extends beyond the screen (PNG capped at 16 384 px / 120 Mpx). Includes connections, boundaries, floating topics, notes / link marks, emojis and Lucide icons, with the font embedded. Option: include collapsed branches. PDF is one page, sized to the map. |
| Markdown list | `# Title`, nested bullets, notes as quotes, links as links, floating topics and connections listed |
| Markdown + Mermaid | A `mindmap` diagram for GitHub, GitLab, Obsidian… |
| Plain text | Indented outline |
| JSON | Complete, versioned map — re-importable |
| FreeMind `.mm` | Text, folding, sides, colours, fonts, links, notes and cross-links |

**Import**: Mindora JSON (also the step-1 format) and FreeMind `.mm`. **Backup**: one JSON with every map, image, folder and saved
version; **restore** either *adds to* your library (colliding items become copies) or *replaces* it atomically.
Every file is validated and repaired *before* anything is touched; invalid files are rejected with a clear reason
(corrupt JSON, wrong format, data written by a newer version, unsafe links, circular structures…).

## Architecture

```
src/
  types/             data model (schema version 2)
  features/
    editor/
      model/         pure logic: operations, clipboard, history, validation & migration
      engine/        layout (6 layouts + family tree), edges / connections / boundaries, drag-and-drop targets, caches
      …              Canvas, MapView, NodeView, menus, toolbars, dialogs
    library/         cards, rows, folders, bulk bar, dialogs (move, new, your data)
    export/          exporters (graphic + text), importers, FreeMind, PDF writer
    media/           images: reading, shrinking, showing, embedding in files
  store/             Zustand: editor, library, selection, ui, autosave
  services/          Dexie database, repositories, backup, templates, demo data
  components/ hooks/ utils/ styles/ pages/
tests/e2e/           Playwright
scripts/             screenshots, visual regression
```

Design rules kept from step 1: tokens live in `src/styles/tokens.css`; custom CSS is layered under Tailwind utilities;
no gradients, no glassmorphism. Step 2 added behaviour, not a new look — see the visual-regression result in
`DESIGN_REFERENCE.md`.

### Data model (`src/types/mindmap.ts`)
`MindMap` (with `schemaVersion`) holds `nodes` (`MindMapNode`: id, `parentId`, sibling `order`, text, `children`,
`collapsed`, `side`, `layoutMode` auto | manual, `position`, branch `layout`, `style`, `branchColor`, icon, `notes`, `link`; in family trees `person`, `relation`, `coParentId`, `marriage`, `ended`; `media` for its image),
`connections` (`MindMapConnection`), `boundaries`, `viewport`, theme and layout. Also `MindMapFolder`, `MindMapRevision`,
`MindMapTheme`, `NodeStyle`. The central topic is the root; floating topics are extra top-level topics.

**Family trees** (`layout: 'family'`, rules in `model/family.ts`): a spouse is a topic attached to its partner with
`relation: 'spouse'`; children always hang from the partner and name their other parent with `coParentId`. The parents of
someone who married in are attached above them with `relation: 'parent'`, and so on up. A marriage is stored on the spouse (`marriage: { date?, place? }`; absent = not married), and so is the end of the union (`ended: { date? }`). The other unions of a spouse, and their children, hang from the spouse itself. These fields are
optional, so older files are unchanged and the schema version stays 2.

**Versioned and extensible**: `parseMap` migrates any older record step by step (`migrations` table) and repairs structural
damage; data from a *newer* version is refused rather than corrupted. `ext` bags on maps and topics
survive a round trip.

**Images**: a topic only holds a reference and a displayed size (`media: [{ assetId, width, height, alt? }]`); the bytes are in the `assets` store.
Ids are derived from the content, so copies of a topic, copies of a map and saved versions share one file. Deleting a map for good deletes the images nobody else uses;
an image removed from a topic is kept for a day (undo), then freed. JSON exports and backups carry the images as data URLs (`assets`), checked on import.

### Persistence
IndexedDB (`mindora` database, schema v3: `maps`, `folders`, `meta`, `revisions`, `assets`). The open map is saved automatically
(debounced), with a discreet status (*Saved on this device / Saving… / Unsaved changes*). If storage fails (quota, private
mode) the latest version stays in memory, the status turns into **Not saved · Retry**, saves are retried with back-off and
closing the tab warns you. Library actions that fail re-read the database so the list never lies. The last viewport,
theme, layout, positions, folders and favourites are persisted; UI preferences (view, sort, export choice) use `localStorage`.

## Quality

- **118 unit tests** (Vitest): data model, family trees, migration & repair, operations, clipboard, history, layouts (no overlap in all six),
  drop targets, connections, exports, FreeMind round trip, PDF structure, database migration, backup / restore.
- **80 end-to-end tests** (Playwright): creating maps and branches, family trees, editing, deleting, drag-and-drop, shortcuts (Windows and
  macOS conventions), undo / redo, reload persistence, duplication, import / export of every format, backup / restore,
  touch (pan, pinch), storage errors, dozens of maps, huge maps, no paywall.
- **No visual regression**: `npm run visual` compares 23 screens (desktop, tablet, phone) with the step-1 references —
  identical (≤ 0.05 % of pixels) except the menus / dialogs that gained features.
- `npm run lint`, `npm test`, `npm run build` all pass with zero warnings.

### Performance
Headless Chromium on a modest CPU, `npm run test:e2e -- performance`, one run, frame times in ms:

| Topics | Open map | Add topic | Keystroke | Pan (avg / p95) | Drag a branch (avg / p95) | Collapse |
| --- | --- | --- | --- | --- | --- | --- |
| 100 | 1.2 s | 71 ms | 18 ms | 16.7 / 16.8 | 16.7 / 16.8 | 38 ms |
| 500 | 1.5 s | 106 ms | 24 ms | 16.7 / 17.2 | 18.9 / 33.3 | 65 ms |
| 1 000 | 1.8 s | 107 ms | 44 ms | 18.5 / 24.8 | 26.3 / 62.7 | 112 ms |

16.7 ms = 60 fps. How: topics, branches and layout items keep their identity between layouts (React skips what did not
change), measurements are cached per topic, the drag preview only moves the dragged branch, and edits never trigger a
full re-render of the canvas. A 1 500-topic map opens, edits and exports fine.

## Known limits (V1)

- No images, sharing, collaboration or AI (planned for later versions, V2 will add images).
- PDF export is a single raster page (JPEG at 2×), not vector text.
- Mermaid mind maps have a single root and no cross-links: floating topics are grouped under a branch, connections are listed.
- FreeMind has no emoji icons or floating topics: emojis are prefixed to the text, floating topics become first-level topics.
- Verified in Chromium only (Playwright); Safari and Firefox are not exercised.
- Touch: drag a topic after a ~0.3 s long-press; rectangle selection is mouse-only (use *Select branch / siblings / all* on touch).
