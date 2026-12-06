# Mindora

A free, local-first web app to create and manage mind maps — no subscription, no card limit, no upgrade prompts.
Its UI follows MindMeister's graphic language and ergonomics (see [`DESIGN_REFERENCE.md`](./DESIGN_REFERENCE.md) for
what was measured, what was estimated, and the known gaps).

**Status: step 1 — project initialisation and UI reproduction.** Library and editor are graphically complete and
functional; images, sharing, AI and collaboration are out of scope.

## Stack

React 19 · TypeScript · Vite · Tailwind CSS v4 + custom CSS · Zustand · React Router · Lucide React · Dexie (IndexedDB) ·
SVG for connections.

## Getting started

```bash
npm install
npm run dev        # http://localhost:5173
npm run typecheck
npm run build      # tsc -b && vite build
npm run preview
```

Maps and folders are stored in your browser (IndexedDB database `mindora`) and seeded once with demo content.
Open the demo map at `/map/demo-product-launch`.

### Screenshots

With the dev server running (needs Playwright resolvable from Node):

```bash
NODE_PATH=$(npm root -g) node scripts/screenshots.cjs   # → docs/screenshots/
```

## Structure

```
src/
  components/        reusable UI primitives (Button, Popover, Menu, Dialog, Tooltip…)
  pages/             route pages (Home, Recents, Favorites, Maps, Trash, Editor, NotFound)
  features/
    library/         cards, rows, folders, dialogs, sidebar, top bar
    editor/          canvas, nodes, layout engine (engine/), floating toolbar, menus, controls
    export/          PNG / SVG / Markdown / text / JSON
    media/           reserved for step 2
  store/             Zustand stores (library, editor, ui)
  hooks/ types/ services/ utils/
  styles/            design tokens (tokens.css / tokens.ts), base, components, editor CSS
```

Design tokens are centralised in `src/styles/tokens.css`, each tagged **[M]**easured or **[E]**stimated.
