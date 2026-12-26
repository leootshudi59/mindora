import { create } from 'zustand'
import type {
  Marriage,
  NodeMedia,
  BranchLayout,
  ConnectionStyle,
  MindMap,
  MindMapBoundary,
  MindMapContent,
  MindMapLayout,
  MindMapRevision,
  NodeIcon,
  PersonDetails,
  Point,
  ThemeId,
  ViewMode,
  UnionEnd,
  Viewport,
} from '@/types'
import { describeStorageError, ensureSeeded, mapRepository, revisionRepository } from '@/services/mapRepository'
import { layoutFor } from '@/features/editor/engine/layoutCache'
import type { DropTarget } from '@/features/editor/engine/dnd'
import type { LayoutResult } from '@/features/editor/engine/layout'
import { bloodParentOf, childrenOf, hasOffspring, isFamily, otherParentOf, partnerOf, personLines, type Union } from '@/features/editor/model/family'
import * as ops from '@/features/editor/model/operations'
import { fitSide, IMAGE_MAX, IMAGE_MIN, IMAGE_SIZES, imageOf } from '@/features/editor/model/media'
import { ImageError, storeImage, type StoredImage } from '@/features/media/images'
import { extractClip, pasteClip, rememberClip, resolvePaste, type ClipPayload } from '@/features/editor/model/clipboard'
import {
  createHistory,
  dropCurrent,
  jump,
  pushEntry,
  redo as redoHistory,
  replaceCurrent,
  undo as undoHistory,
  type History,
  type PushOptions,
} from '@/features/editor/model/history'
import { descendantsOf, dfsOrder, docOf, floatingIds, topLevelIds, type Doc } from '@/utils/tree'
import { flushSave, markDirty, noteRevisionBase, resetSaveState, scheduleViewportSave, setViewportProvider, snapshotIfChanged, AUTO_REVISION_INTERVAL_MS } from './autosave'
import { useUiStore } from './uiStore'

export interface Camera {
  x: number
  y: number
  k: number
}

/** The undoable part of a map. */
/** `rootId` is part of it: adding a parent above the oldest person of a family tree moves the root. */
type Snapshot = Pick<MindMapContent, 'title' | 'themeId' | 'layout' | 'rootId' | 'nodes' | 'connections' | 'boundaries'>

export type TimelineEntry = History<Snapshot>['entries'][number]

export const ZOOM_MIN = 0.1
export const ZOOM_MAX = 4

const snapOf = (m: MindMap): Snapshot => ({ title: m.title, themeId: m.themeId, layout: m.layout, rootId: m.rootId, nodes: m.nodes, connections: m.connections, boundaries: m.boundaries })
const clampZoom = (k: number) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, k))

/** Transient state while a branch is being dragged (not part of the history). */
export interface DragPreview {
  /** top-most dragged topics */
  ids: string[]
  /** world-space displacement of the pointer since the drag began */
  dx: number
  dy: number
  drop: DropTarget | null
}

export interface ConnectMode {
  fromId: string
}

interface EditorState {
  map: MindMap | null
  status: 'idle' | 'loading' | 'ready' | 'missing'
  history: History<Snapshot>
  /** @deprecated alias of `history.entries` / `history.cursor` for the History menu */
  timeline: TimelineEntry[]
  cursor: number

  /** All selected topics; `selectedId` is the primary one (the last clicked). */
  selectedIds: string[]
  selectedId: string | null
  selectedConnectionId: string | null
  selectedBoundaryId: string | null
  connectMode: ConnectMode | null
  editing: { id: string; draft: string; isNew: boolean } | null
  drag: DragPreview | null

  viewMode: ViewMode
  focusMode: boolean
  presenting: boolean
  presentIndex: number
  searchOpen: boolean
  searchQuery: string
  searchIndex: number

  camera: Camera
  animateCamera: boolean
  /** Size of the canvas element in screen px. */
  canvas: { w: number; h: number }
  /** What to do once the canvas has a size: fit the map, or restore the last viewport. */
  pendingView: 'fit' | Viewport | null

  exportOpen: boolean
  shortcutsOpen: boolean
  notesFor: string | null
  linkFor: string | null
  versionsOpen: boolean
  /** Family tree: the panel of the selected person is shown (clicking a person opens it, its × closes it). */
  personOpen: boolean
  /** Family tree: person whose name field should take the focus (just added from the panel). */
  personFocus: string | null

  load: (id: string) => Promise<void>
  unload: () => void
  setCanvasSize: (w: number, h: number) => void
  setCamera: (cam: Camera, animate?: boolean) => void
  zoomBy: (factor: number) => void
  zoomTo: (k: number) => void
  fit: (animate?: boolean) => void
  centerOn: (id: string, animate?: boolean, k?: number) => void
  recenter: () => void
  applyPendingView: () => void
  getViewport: () => Viewport | undefined
  screenToWorld: (sx: number, sy: number) => Point

  select: (id: string | null) => void
  toggleSelect: (id: string) => void
  selectMany: (ids: string[], primary?: string | null) => void
  selectAll: () => void
  selectBranch: (id?: string | null) => void
  selectSiblings: (id?: string | null) => void
  selectConnection: (id: string | null) => void
  selectBoundary: (id: string | null) => void
  startEdit: (id?: string | null, isNew?: boolean) => void
  setDraft: (text: string) => void
  /** `keepEmpty`: keep a new person without a name (the user moved on to their details). */
  commitEdit: (opts?: { keepEmpty?: boolean }) => void
  cancelEdit: () => void

  addChild: (parentId?: string | null) => void
  addSibling: (id?: string | null, where?: 'after' | 'before') => void
  addFloating: (position?: Point) => void
  deleteNode: (id?: string | null) => void
  duplicateNode: (id?: string | null) => void
  copy: () => string | null
  cut: () => string | null
  paste: (text?: string, at?: Point) => boolean
  hasClipboard: () => boolean
  dropNodes: (ids: string[], drop: Extract<DropTarget, { kind: 'child' }>) => void
  moveFree: (ids: string[], dx: number, dy: number) => void
  detachToFloating: (id?: string | null) => void
  reorder: (delta: -1 | 1, id?: string | null) => void
  setDrag: (drag: DragPreview | null) => void

  toggleCollapse: (id?: string | null) => void
  collapseBranch: (id: string, collapsed: boolean) => void
  setAllCollapsed: (collapsed: boolean) => void
  showLevels: (level: number) => void
  indent: (id?: string | null) => void
  outdent: (id?: string | null) => void

  updateStyle: (patch: Parameters<typeof ops.patchStyle>[2], ids?: string[]) => void
  toggleBold: () => void
  toggleItalic: () => void
  resetStyle: (id?: string | null) => void
  setBranchColor: (id: string | null, color: string | null) => void
  setIcon: (icon: NodeIcon | null, id?: string | null) => void
  setNotes: (id: string, notes: string) => void
  /**
   * Stores pictures and shows them: the first one in the topic `nodeId` (a new child when it already has an image, unless
   * `replace`), the others in new children; or in new floating topics at `position`.
   */
  addImages: (files: Blob[], at: { nodeId?: string; replace?: boolean; position?: Point }) => Promise<void>
  /** `session` groups a continuous change (dragging the handle) into one undo step */
  resizeImage: (id: string, width: number, session: string) => void
  setImageAlt: (id: string, alt: string, session: string) => void
  removeImage: (id: string) => void
  setLink: (id: string, url: string) => boolean
  /** Family tree: adds a relative of a person and selects them. */
  addRelative: (relation: 'spouse' | 'child' | 'parent', id?: string | null) => void
  /** Family tree: edits a person. `session` groups everything typed in one visit of a field into one undo step. */
  updatePerson: (id: string, patch: Partial<PersonDetails> & { name?: string }, session: string) => void
  /** blended families: gives a child to another union around its parents */
  setParents: (childId: string, union: Union) => void
  /** says which person is the user (`null` = nobody) */
  setMe: (id: string | null) => void
  /** `null` = not married; `spouseId` is the attached spouse of the couple */
  updateMarriage: (spouseId: string, patch: Marriage | null, session: string) => void
  /** divorce or separation; `null` = still together */
  updateUnionEnd: (spouseId: string, end: UnionEnd | null, session: string) => void
  setOtherParent: (childId: string, coParentId: string | null) => void
  setPersonOpen: (open: boolean) => void
  clearPersonFocus: () => void
  setTheme: (id: ThemeId) => void
  setLayout: (layout: MindMapLayout) => void
  setBranchLayout: (layout: BranchLayout | undefined, id?: string | null) => void
  setTitle: (title: string) => void
  navigate: (dir: 'up' | 'down' | 'left' | 'right') => void

  startConnect: (fromId?: string | null) => void
  cancelConnect: () => void
  completeConnect: (toId: string) => void
  addConnection: (fromId: string, toId: string, style?: ConnectionStyle) => string | null
  updateConnection: (id: string, patch: Parameters<typeof ops.updateConnection>[2], key?: string) => void
  removeConnection: (id: string) => void
  addBoundary: (ids?: string[]) => void
  updateBoundary: (id: string, patch: Partial<Omit<MindMapBoundary, 'id'>>, key?: string) => void
  removeBoundary: (id: string) => void

  undo: () => void
  redo: () => void
  jumpTo: (index: number) => void

  setViewMode: (mode: ViewMode) => void
  setFocusMode: (on: boolean) => void
  openSearch: () => void
  closeSearch: () => void
  setSearchQuery: (q: string) => void
  stepSearch: (delta: 1 | -1) => void
  startPresentation: () => void
  stopPresentation: () => void
  stepPresentation: (delta: 1 | -1) => void
  setExportOpen: (open: boolean) => void
  setShortcutsOpen: (open: boolean) => void
  setNotesFor: (id: string | null) => void
  setLinkFor: (id: string | null) => void
  setVersionsOpen: (open: boolean) => void
  saveVersion: (label?: string) => Promise<MindMapRevision | null>
  restoreRevision: (rev: MindMapRevision) => Promise<void>
  /** library-level fields (not undoable): favourite / trash */
  patchMeta: (patch: Partial<Pick<MindMap, 'favorite' | 'trashedAt'>>) => void
}

/** The siblings of a topic as the user sees them: a family tree may draw them in another order than the outline. */
export function displayedPeers({ map, viewMode }: Pick<EditorState, 'map' | 'viewMode'>, id: string): string[] {
  if (!map) return []
  const peers = ops.peersOf(map.nodes, id)
  if (!isFamily(map) || viewMode === 'outline') return peers
  const { items } = layoutFor(map)
  return peers.every((p) => items[p]) ? peers.sort((a, b) => items[a]!.x - items[b]!.x) : peers
}

/** Topics matching a query in their text, notes or (family trees) personal details, in document order. */
export function searchMatches(map: MindMap | null, query: string): string[] {
  const q = query.trim().toLowerCase()
  if (!map || !q) return []
  return dfsOrder(map.nodes, map.rootId).filter((id) => {
    const n = map.nodes[id]!
    return n.text.toLowerCase().includes(q) || (n.notes?.toLowerCase().includes(q) ?? false) || (imageOf(n)?.alt?.toLowerCase().includes(q) ?? false) || personLines(n.person, n).some((l) => l.toLowerCase().includes(q))
  })
}

/** Width taken by the person panel (with its margin), and the canvas width from which the whole tree can fit beside it. */
const PERSON_PANEL_W = 312
export const PERSON_PANEL_MIN_CANVAS = 1000

const EMPTY_HISTORY: History<Snapshot> = { entries: [], cursor: 0 }

export const useEditorStore = create<EditorState>((set, get) => {
  /** Applies a history change to the store and keeps the legacy `timeline` / `cursor` mirrors in sync. */
  const setHistory = (history: History<Snapshot>, extra: Partial<EditorState> = {}) => set({ history, timeline: history.entries, cursor: history.cursor, ...extra })

  const selection = (ids: string[], primary?: string | null): Partial<EditorState> => ({
    selectedIds: ids,
    selectedId: primary === undefined ? (ids[ids.length - 1] ?? null) : primary,
    selectedConnectionId: null,
    selectedBoundaryId: null,
  })

  /** Record an undoable change. Pass `opts.key` for continuous operations so they merge into one step. */
  const commit = (label: string, patch: Partial<Snapshot>, extra: Partial<EditorState> = {}, opts: PushOptions = {}) => {
    const { map, history } = get()
    if (!map) return
    const next: MindMap = { ...map, ...patch, updatedAt: Date.now() }
    setHistory(pushEntry(history, label, snapOf(next), opts), { map: next, ...extra })
  }

  const applySnapshot = (index: number) => {
    const { map, history, selectedIds } = get()
    const entry = history.entries[index]
    if (!map || !entry) return
    const next: MindMap = { ...map, ...entry.snap, updatedAt: Date.now() }
    const keep = selectedIds.filter((id) => next.nodes[id])
    set({
      map: next,
      editing: null,
      connectMode: null,
      drag: null,
      ...selection(keep.length ? keep : [next.rootId]),
    })
    setHistory(jump(history, index))
  }

  /** Drop the latest history entry (used when a freshly added topic is left empty). */
  const discardLast = () => {
    const { history } = get()
    if (history.cursor <= 0) return
    const prev = dropCurrent(history)
    setHistory(prev)
    applySnapshot(prev.cursor)
  }

  const doc = (): Doc | null => {
    const m = get().map
    return m ? docOf(m) : null
  }

  const target = (id?: string | null) => id ?? get().selectedId
  /** The topics an action applies to: the whole selection when `id` is part of it, else just `id`. */
  const targets = (id?: string | null): string[] => {
    const { selectedIds, selectedId } = get()
    if (id) return selectedIds.includes(id) ? selectedIds : [id]
    return selectedIds.length ? selectedIds : selectedId ? [selectedId] : []
  }

  const moveCamera = (cam: Camera, animate: boolean) => set({ camera: cam, animateCamera: animate })

  const centerOnItem = (id: string, animate: boolean, k?: number) => {
    const { map, canvas, camera } = get()
    if (!map) return
    const item = layoutFor(map).items[id]
    if (!item) return
    const kk = clampZoom(k ?? camera.k)
    moveCamera({ k: kk, x: canvas.w / 2 - (item.x + item.w / 2) * kk, y: canvas.h / 2 - (item.y + item.h / 2) * kk }, animate)
  }

  /** Pan only when the freshly created topic is outside the visible area. */
  const centerIfOffscreen = (id: string) => {
    const { map, camera, canvas } = get()
    if (!map || !canvas.w) return
    const it = layoutFor(map).items[id]
    if (!it) return
    const sx = camera.x + it.x * camera.k
    const sy = camera.y + it.y * camera.k
    const m = 80
    if (sx < m || sy < m + 40 || sx + it.w * camera.k > canvas.w - m || sy + it.h * camera.k > canvas.h - m) centerOnItem(id, true)
  }

  const revealAndFocus = (id: string) => {
    const { map } = get()
    if (!map) return
    const nodes = ops.revealNode(map.nodes, id)
    if (nodes !== map.nodes) set({ map: { ...map, nodes } })
    set(selection([id]))
    requestAnimationFrame(() => centerOnItem(id, true))
  }

  /** Nearest visible topic in a direction (used when the hierarchy has no neighbour to offer). */
  const nearestInDirection = (layout: LayoutResult, fromId: string, dir: 'up' | 'down' | 'left' | 'right'): string | null => {
    const a = layout.items[fromId]!
    const ax = a.x + a.w / 2
    const ay = a.y + a.h / 2
    let best: string | null = null
    let bestScore = Infinity
    for (const id of layout.order) {
      if (id === fromId) continue
      const b = layout.items[id]!
      const dx = b.x + b.w / 2 - ax
      const dy = b.y + b.h / 2 - ay
      const along = dir === 'right' ? dx : dir === 'left' ? -dx : dir === 'down' ? dy : -dy
      const across = dir === 'right' || dir === 'left' ? dy : dx
      if (along <= 4 || Math.abs(across) > along * 1.4) continue
      const score = along + Math.abs(across) * 1.6
      if (score < bestScore) {
        bestScore = score
        best = id
      }
    }
    return best
  }

  const viewportOf = (): Viewport | undefined => {
    const { camera, canvas, map } = get()
    if (!map || !canvas.w) return undefined
    return { x: (canvas.w / 2 - camera.x) / camera.k, y: (canvas.h / 2 - camera.y) / camera.k, zoom: camera.k }
  }

  let revisionTimer: ReturnType<typeof setInterval> | undefined

  return {
    map: null,
    status: 'idle',
    history: EMPTY_HISTORY,
    timeline: [],
    cursor: 0,
    selectedIds: [],
    selectedId: null,
    selectedConnectionId: null,
    selectedBoundaryId: null,
    connectMode: null,
    editing: null,
    drag: null,
    viewMode: 'map',
    focusMode: false,
    presenting: false,
    presentIndex: 0,
    searchOpen: false,
    searchQuery: '',
    searchIndex: 0,
    camera: { x: 0, y: 0, k: 1 },
    animateCamera: false,
    canvas: { w: 0, h: 0 },
    pendingView: 'fit',
    exportOpen: false,
    shortcutsOpen: false,
    notesFor: null,
    linkFor: null,
    versionsOpen: false,
    personOpen: true,
    personFocus: null,

    load: async (id) => {
      const seq = ++loadSeq
      await flushSave()
      if (seq !== loadSeq) return
      set({ status: 'loading' })
      await ensureSeeded() // deep link on a first visit
      const map = await mapRepository.get(id)
      if (seq !== loadSeq) return // a newer load() / unload() superseded this one
      if (!map) {
        set({ status: 'missing', map: null })
        return
      }
      resetSaveState()
      noteRevisionBase(map)
      setViewportProvider(viewportOf)
      clearInterval(revisionTimer)
      revisionTimer = setInterval(() => {
        const m = get().map
        if (m) void snapshotIfChanged(m, 'Automatic version')
      }, AUTO_REVISION_INTERVAL_MS)
      setHistory(createHistory(snapOf(map), 'Opened map'), {
        map,
        status: 'ready',
        ...selection([], null),
        editing: null,
        connectMode: null,
        drag: null,
        viewMode: 'map',
        focusMode: false,
        presenting: false,
        searchOpen: false,
        searchQuery: '',
        notesFor: null,
        linkFor: null,
        versionsOpen: false,
        personOpen: true,
        personFocus: null,
        pendingView: map.viewport ?? 'fit',
      })
    },
    unload: () => {
      loadSeq++
      clearInterval(revisionTimer)
      const m = get().map
      void flushSave().then(() => (m ? snapshotIfChanged(m, 'Automatic version') : undefined))
      setViewportProvider(() => undefined)
      setHistory(EMPTY_HISTORY, { map: null, status: 'idle', ...selection([], null), editing: null, presenting: false, drag: null, connectMode: null })
    },

    setCanvasSize: (w, h) => set({ canvas: { w, h } }),
    setCamera: (cam, animate = false) => {
      moveCamera(cam, animate)
      const m = get().map
      if (m && get().status === 'ready') scheduleViewportSave(m.id, viewportOf)
    },
    zoomBy: (factor) => {
      const { camera, canvas } = get()
      const k = clampZoom(camera.k * factor)
      const cx = canvas.w / 2
      const cy = canvas.h / 2
      const wx = (cx - camera.x) / camera.k
      const wy = (cy - camera.y) / camera.k
      get().setCamera({ k, x: cx - wx * k, y: cy - wy * k }, true)
    },
    zoomTo: (k) => {
      const { camera, canvas } = get()
      const kk = clampZoom(k)
      const cx = canvas.w / 2
      const cy = canvas.h / 2
      const wx = (cx - camera.x) / camera.k
      const wy = (cy - camera.y) / camera.k
      get().setCamera({ k: kk, x: cx - wx * kk, y: cy - wy * kk }, true)
    },
    fit: (animate = true) => {
      const { map, canvas, personOpen, selectedIds } = get()
      if (!map || !canvas.w) return
      const { bounds } = layoutFor(map)
      const bw = Math.max(1, bounds.maxX - bounds.minX)
      const bh = Math.max(1, bounds.maxY - bounds.minY)
      const small = canvas.w < 640
      const padX = small ? 24 : 96
      const padTop = small ? 112 : 96
      const padBottom = small ? 88 : 96
      // family tree: stay clear of the open person panel
      const padRight = isFamily(map) && personOpen && selectedIds.length === 1 && canvas.w >= PERSON_PANEL_MIN_CANVAS ? PERSON_PANEL_W + 36 : padX
      const k = clampZoom(Math.min((canvas.w - padX - padRight) / bw, (canvas.h - padTop - padBottom) / bh, 1.25))
      const cx = (bounds.minX + bounds.maxX) / 2
      const cy = (bounds.minY + bounds.maxY) / 2
      get().setCamera({ k, x: padX + (canvas.w - padX - padRight) / 2 - cx * k, y: padTop + (canvas.h - padTop - padBottom) / 2 - cy * k }, animate)
      set({ pendingView: null })
    },
    centerOn: (id, animate = true, k) => centerOnItem(id, animate, k),
    recenter: () => {
      const { map } = get()
      if (map) centerOnItem(map.rootId, true)
    },
    applyPendingView: () => {
      const { pendingView, canvas } = get()
      if (!pendingView || !canvas.w) return
      if (pendingView === 'fit') {
        get().fit(false)
        return
      }
      const k = clampZoom(pendingView.zoom)
      set({ camera: { k, x: canvas.w / 2 - pendingView.x * k, y: canvas.h / 2 - pendingView.y * k }, animateCamera: false, pendingView: null })
    },
    getViewport: viewportOf,
    screenToWorld: (sx, sy) => {
      const { camera } = get()
      return { x: (sx - camera.x) / camera.k, y: (sy - camera.y) / camera.k }
    },

    /* ---------------------------- selection ---------------------------- */
    select: (id) => {
      const { editing } = get()
      if (editing && editing.id !== id) get().commitEdit()
      set({ ...(id ? selection([id], id) : selection([], null)), personOpen: true })
    },
    toggleSelect: (id) => {
      const { selectedIds, map } = get()
      if (!map?.nodes[id]) return
      if (get().editing) get().commitEdit()
      const has = selectedIds.includes(id)
      const ids = has ? selectedIds.filter((x) => x !== id) : [...selectedIds, id]
      set(selection(ids, has ? (ids[ids.length - 1] ?? null) : id))
    },
    selectMany: (ids, primary) => {
      const { map } = get()
      const valid = ids.filter((id) => map?.nodes[id])
      set(selection(valid, primary === undefined ? undefined : primary))
    },
    selectAll: () => {
      const { map } = get()
      if (!map) return
      const visible = layoutFor(map).order
      set(selection(visible, get().selectedId ?? visible[0] ?? null))
    },
    selectBranch: (id) => {
      const { map } = get()
      const nid = target(id)
      if (!map || !nid || !map.nodes[nid]) return
      const layout = layoutFor(map)
      const ids = [nid, ...descendantsOf(map.nodes, nid).filter((d) => layout.items[d])]
      set(selection(ids, nid))
    },
    selectSiblings: (id) => {
      const { map } = get()
      const nid = target(id)
      const n = nid ? map?.nodes[nid] : undefined
      if (!map || !nid || !n) return
      const sibs = n.parentId ? map.nodes[n.parentId]!.children : [nid]
      set(selection(sibs, nid))
    },
    selectConnection: (id) => set({ selectedConnectionId: id, selectedBoundaryId: null, selectedIds: [], selectedId: null }),
    selectBoundary: (id) => set({ selectedBoundaryId: id, selectedConnectionId: null, selectedIds: [], selectedId: null }),

    /* ------------------------------ editing ----------------------------- */
    startEdit: (id, isNew = false) => {
      const { map } = get()
      const nid = target(id)
      if (!map || !nid || !map.nodes[nid]) return
      set({ ...selection([nid], nid), editing: { id: nid, draft: map.nodes[nid]!.text, isNew }, connectMode: null })
    },
    setDraft: (text) => {
      const e = get().editing
      if (e) set({ editing: { ...e, draft: text } })
    },
    commitEdit: (opts = {}) => {
      const { editing, map, history } = get()
      if (!editing || !map) return
      const node = map.nodes[editing.id]
      set({ editing: null })
      if (!node) return
      const text = editing.draft.replace(/\s+$/g, '')
      if (editing.isNew) {
        if (!text && !opts.keepEmpty) {
          discardLast() // an empty new topic is discarded
          return
        }
        // the text belongs to the "add topic" step: one undo removes both
        const nodes = ops.patchNode(map.nodes, editing.id, { text })
        const next: MindMap = { ...map, nodes, updatedAt: Date.now() }
        setHistory(replaceCurrent(history, snapOf(next)), { map: next })
        return
      }
      // a topic can be just an image
      if (text !== node.text && (text || node.media)) commit('Edit topic', { nodes: ops.patchNode(map.nodes, editing.id, { text }) }, {}, { key: `text:${editing.id}` })
    },
    cancelEdit: () => {
      const { editing } = get()
      if (!editing) return
      set({ editing: null })
      if (editing.isNew) discardLast()
    },

    /* ------------------------------ creation ---------------------------- */
    addChild: (parentId) => {
      const { map } = get()
      const pid = target(parentId) ?? map?.rootId
      if (!map || !pid || !map.nodes[pid]) return
      get().commitEdit()
      const cur = get().map
      if (!cur || !cur.nodes[pid]) return // the node vanished (e.g. an empty new topic was discarded)
      const res = ops.addChild(cur.nodes, pid)
      commit('Add topic', { nodes: res.nodes }, { ...selection([res.id], res.id), editing: { id: res.id, draft: '', isNew: true } })
      requestAnimationFrame(() => centerIfOffscreen(res.id))
    },
    addSibling: (id, where = 'after') => {
      const { map } = get()
      const nid = target(id) ?? map?.rootId
      if (!map || !nid || !map.nodes[nid]) return
      get().commitEdit()
      const cur = get().map
      if (!cur || !cur.nodes[nid]) return
      const res = ops.addSibling(cur.nodes, nid, '', where)
      commit('Add topic', { nodes: res.nodes }, { ...selection([res.id], res.id), editing: { id: res.id, draft: '', isNew: true } })
      requestAnimationFrame(() => centerIfOffscreen(res.id))
    },
    addFloating: (position) => {
      const d = doc()
      const { canvas } = get()
      if (!d) return
      get().commitEdit()
      const at = position ?? get().screenToWorld(canvas.w / 2, canvas.h / 2)
      const res = ops.addFloating(d, at)
      commit('Add floating topic', { nodes: res.nodes }, { ...selection([res.id], res.id), editing: { id: res.id, draft: '', isNew: true } })
    },
    deleteNode: (id) => {
      const d = doc()
      const ids = targets(id)
      if (!d || !ids.length) return
      const res = ops.removeNodes(d, ids)
      if (!res) return // the central topic can't be deleted
      commit('Delete topic', { nodes: res.doc.nodes, connections: res.doc.connections, boundaries: res.doc.boundaries }, { ...selection([res.next], res.next), editing: null })
    },
    duplicateNode: (id) => {
      const d = doc()
      const ids = targets(id)
      if (!d || !ids.length) return
      const res = ops.duplicateNodes(d, ids)
      if (res) commit('Duplicate topic', { nodes: res.doc.nodes, connections: res.doc.connections }, selection(res.ids))
    },

    /* ----------------------------- clipboard ---------------------------- */
    copy: () => {
      const d = doc()
      const ids = targets()
      if (!d || !ids.length) return null
      const payload = extractClip(d, ids)
      return payload ? rememberClip(payload) : null
    },
    cut: () => {
      const text = get().copy()
      if (text === null) return null
      const ids = targets().filter((id) => id !== get().map?.rootId)
      if (ids.length) get().deleteNode(ids[0])
      return text
    },
    paste: (text, at) => {
      const d = doc()
      if (!d) return false
      const payload: ClipPayload | null = resolvePaste(text ?? '')
      if (!payload) return false
      get().commitEdit()
      const sel = get().selectedId
      const parentId = sel && get().map?.nodes[sel] ? sel : d.rootId
      const res = pasteClip(d, payload, at ? { position: at } : { parentId })
      if (!res) return false
      commit('Paste', { nodes: res.doc.nodes, connections: res.doc.connections }, selection(res.ids))
      requestAnimationFrame(() => res.ids[0] && centerIfOffscreen(res.ids[0]))
      return true
    },
    hasClipboard: () => resolvePaste('') !== null,

    /* ----------------------------- movement ----------------------------- */
    setDrag: (drag) => set({ drag }),
    dropNodes: (ids, drop) => {
      const d = doc()
      if (!d) return
      const moving = topLevelIds(d.nodes, ids.filter((id) => id !== d.rootId))
      const next = ops.moveNodes(d, moving, { parentId: drop.parentId, index: drop.index, side: drop.side, ...('coParentId' in drop ? { coParentId: drop.coParentId } : {}) })
      if (!next) return
      // no history entry when the topics ended up exactly where they were
      const changed = moving.some((id) => d.nodes[id]!.coParentId !== next.nodes[id]!.coParentId || d.nodes[id]!.parentId !== next.nodes[id]!.parentId || d.nodes[id]!.order !== next.nodes[id]!.order || d.nodes[id]!.side !== next.nodes[id]!.side || d.nodes[id]!.layoutMode !== next.nodes[id]!.layoutMode)
      if (!changed) return
      commit('Move topic', { nodes: next.nodes }, selection(moving))
    },
    moveFree: (ids, dx, dy) => {
      const { map } = get()
      if (!map || (!dx && !dy)) return
      const layout = layoutFor(map)
      let cur: Doc = docOf(map)
      for (const id of topLevelIds(map.nodes, ids.filter((x) => x !== map.rootId))) {
        const it = layout.items[id]
        const n = cur.nodes[id]
        if (!it || !n) continue
        if (n.parentId && map.layout !== 'manual') {
          // dropped in empty space in an automatic layout: the branch becomes a floating topic
          const detached = ops.detachToFloating(cur, id, { x: it.x + dx, y: it.y + dy })
          if (detached) cur = detached
          continue
        }
        let nodes = ops.translatePositions(cur.nodes, [id], dx, dy)
        if (!nodes[id]!.position) nodes = ops.setPositions(nodes, { [id]: { x: it.x + dx, y: it.y + dy } })
        else if (nodes[id]!.layoutMode !== 'manual') nodes = ops.patchNode(nodes, id, { layoutMode: 'manual' })
        cur = { ...cur, nodes }
      }
      commit('Move topic', { nodes: cur.nodes })
    },
    detachToFloating: (id) => {
      const d = doc()
      const nid = target(id)
      const { map } = get()
      if (!d || !nid || !map) return
      const it = layoutFor(map).items[nid]
      const res = ops.detachToFloating(d, nid, it ? { x: it.x + 40, y: it.y + 40 } : { x: 0, y: 0 })
      if (!res) return
      let nodes = res.nodes
      if (isFamily(map)) {
        // a whole family may come along: put it beside the tree rather than on top of it
        const { items } = layoutFor({ ...map, nodes })
        const root = items[nid]!.treeRoot
        const all = Object.values(items)
        const right = Math.max(...all.filter((i) => i.treeRoot !== root).map((i) => i.x + i.w))
        const left = Math.min(...all.filter((i) => i.treeRoot === root).map((i) => i.x))
        nodes = ops.translatePositions(nodes, [root], right + 80 - left, 0)
      }
      commit('Detach topic', { nodes }, selection([nid], nid))
      centerIfOffscreen(nid)
    },
    reorder: (delta, id) => {
      const d = doc()
      const nid = target(id)
      if (!d || !nid) return
      const res = ops.reorder(d, nid, delta, displayedPeers(get(), nid))
      if (res) commit('Reorder topic', { nodes: res.nodes }, {}, { key: `reorder:${nid}` })
    },

    toggleCollapse: (id) => {
      const { map } = get()
      const nid = target(id)
      const node = nid ? map?.nodes[nid] : undefined
      if (!map || !nid || !node || !hasOffspring(map.nodes, nid)) return
      commit(node.collapsed ? 'Expand branch' : 'Collapse branch', { nodes: ops.patchNode(map.nodes, nid, { collapsed: !node.collapsed }) })
    },
    collapseBranch: (id, collapsed) => {
      const { map } = get()
      if (!map) return
      commit(collapsed ? 'Collapse branch' : 'Expand branch', { nodes: ops.setCollapsedDeep(map.nodes, id, collapsed, true) })
    },
    setAllCollapsed: (collapsed) => {
      const { map } = get()
      if (!map) return
      // the central topic always stays open
      let nodes = ops.setCollapsedDeep(map.nodes, map.rootId, collapsed, false)
      for (const f of floatingIds(map.nodes, map.rootId)) nodes = ops.setCollapsedDeep(nodes, f, collapsed, true)
      commit(collapsed ? 'Collapse all' : 'Expand all', { nodes })
      requestAnimationFrame(() => get().fit(true))
    },
    showLevels: (level) => {
      const d = doc()
      if (!d) return
      commit(Number.isFinite(level) ? `Show ${level} level${level === 1 ? '' : 's'}` : 'Show all levels', { nodes: ops.showLevels(d, level) })
      requestAnimationFrame(() => get().fit(true))
    },
    indent: (id) => {
      const d = doc()
      const nid = target(id)
      if (!d || !nid) return
      const res = ops.indentNode(d, nid)
      if (res) commit('Indent topic', { nodes: res.nodes })
    },
    outdent: (id) => {
      const d = doc()
      const nid = target(id)
      if (!d || !nid) return
      const res = ops.outdentNode(d, nid)
      if (res) commit('Outdent topic', { nodes: res.nodes })
    },

    /* ------------------------------- style ------------------------------ */
    updateStyle: (patch, ids) => {
      const { map } = get()
      const list = ids ?? targets()
      if (!map || !list.length) return
      const keys = Object.keys(patch).sort().join(',')
      commit('Change style', { nodes: ops.patchStyle(map.nodes, list, patch) }, {}, { key: `style:${keys}:${list.join('|')}` })
    },
    toggleBold: () => {
      const { map } = get()
      const ids = targets()
      if (!map || !ids.length) return
      const it = layoutFor(map).items[ids[ids.length - 1]!]
      if (it) get().updateStyle({ bold: it.style.fontWeight < 600 }, ids)
    },
    toggleItalic: () => {
      const { map } = get()
      const ids = targets()
      if (!map || !ids.length) return
      const it = layoutFor(map).items[ids[ids.length - 1]!]
      if (it) get().updateStyle({ italic: !it.style.italic }, ids)
    },
    resetStyle: (id) => {
      const { map } = get()
      const ids = targets(id)
      if (!map || !ids.length) return
      commit('Reset style', { nodes: ops.resetStyle(map.nodes, ids) })
    },
    setBranchColor: (id, color) => {
      const { map } = get()
      const ids = id ? targets(id) : targets()
      if (!map || !ids.length) return
      commit('Change branch colour', { nodes: ops.setBranchColor(map.nodes, ids, color) }, {}, { key: `branch:${ids.join('|')}` })
    },
    setIcon: (icon, id) => {
      const { map } = get()
      const ids = targets(id)
      if (!map || !ids.length) return
      commit(icon ? 'Set icon' : 'Remove icon', { nodes: ops.setIcon(map.nodes, ids, icon) })
    },
    setNotes: (id, notes) => {
      const { map } = get()
      if (!map?.nodes[id]) return
      if ((map.nodes[id]!.notes ?? '') === notes.trim() && notes.trim()) return
      commit(notes.trim() ? 'Edit note' : 'Remove note', { nodes: ops.setNotes(map.nodes, id, notes) }, {}, { key: `notes:${id}` })
    },
    addImages: async (files, at) => {
      const mapId = get().map?.id
      const toast = useUiStore.getState().toast
      const family = isFamily(get().map)
      if (!mapId) return
      if (family && !at.nodeId) {
        toast('Select the person this photo is for')
        return
      }
      const stored: StoredImage[] = []
      for (const f of family || at.replace ? files.slice(0, 1) : files) {
        try {
          stored.push(await storeImage(f))
        } catch (e) {
          toast(e instanceof ImageError ? e.message : describeStorageError(e), { duration: 6000 })
        }
      }
      if (!stored.length || get().map?.id !== mapId) return
      get().commitEdit()
      const d = doc()!
      const media = ({ assetId, width, height }: StoredImage, side: number): NodeMedia => ({ assetId, ...fitSide(width, height, side) })
      // small pictures are not blown up
      const usual = (s: StoredImage) => Math.min(IMAGE_SIZES[family ? 0 : 1].side, Math.max(s.width, s.height, IMAGE_MIN))
      let nodes = d.nodes
      let label = 'Add image'
      const shown: string[] = []
      if (at.nodeId) {
        const node = nodes[at.nodeId]
        if (!node) return // deleted in the meantime
        const old = imageOf(node)
        if (!old || at.replace || family) {
          const first = stored.shift()!
          nodes = ops.patchNode(nodes, node.id, { media: [media(first, old ? Math.max(old.width, old.height) : usual(first))] })
          if (old) label = 'Replace image'
          shown.push(node.id)
        }
        for (const s of stored) {
          const res = ops.addChild(nodes, node.id)
          nodes = ops.patchNode(res.nodes, res.id, { media: [media(s, usual(s))] })
          shown.push(res.id)
        }
      } else {
        const { canvas } = get()
        const p = at.position ?? get().screenToWorld(canvas.w / 2, canvas.h / 2)
        stored.forEach((s, i) => {
          const m = media(s, usual(s))
          const res = ops.addFloating({ ...d, nodes }, { x: p.x - m.width! / 2 + i * 32, y: p.y - m.height! / 2 + i * 32 })
          nodes = ops.patchNode(res.nodes, res.id, { media: [m] })
          shown.push(res.id)
        })
      }
      commit(label, { nodes }, selection(shown))
      requestAnimationFrame(() => centerIfOffscreen(shown.at(-1)!))
    },
    resizeImage: (id, width, session) => {
      const { map } = get()
      const im = imageOf(map?.nodes[id])
      if (!map || !im) return
      const longest = Math.max(im.width, im.height)
      const side = Math.min(IMAGE_MAX, Math.max(IMAGE_MIN, (width / im.width) * longest))
      const size = fitSide(im.width, im.height, side)
      if (size.width === im.width && size.height === im.height) return
      commit('Resize image', { nodes: ops.patchNode(map.nodes, id, { media: [{ ...map.nodes[id]!.media![0]!, ...size }] }) }, {}, { key: `image:${id}:${session}` })
    },
    setImageAlt: (id, alt, session) => {
      const { map } = get()
      const m = map?.nodes[id]?.media?.[0]
      if (!map || !m) return
      const { alt: _old, ...rest } = m
      commit('Describe image', { nodes: ops.patchNode(map.nodes, id, { media: [alt ? { ...rest, alt } : rest] }) }, {}, { key: `alt:${id}:${session}` })
    },
    removeImage: (id) => {
      const { map } = get()
      const node = map?.nodes[id]
      if (!map || !node?.media) return
      const { media: _gone, ...rest } = node
      commit('Remove image', { nodes: { ...map.nodes, [id]: rest } })
      // nothing left in the topic: offer to write in it
      if (!node.text.trim() && !isFamily(map)) get().startEdit(id)
    },
    setLink: (id, url) => {
      const { map } = get()
      if (!map?.nodes[id]) return false
      const nodes = ops.setLink(map.nodes, id, url)
      if (!nodes) return false
      commit(url.trim() ? 'Set link' : 'Remove link', { nodes })
      return true
    },
    addRelative: (relation, id) => {
      const d = doc()
      const nid = target(id)
      if (!d || !nid || !d.nodes[nid]) return
      get().commitEdit({ keepEmpty: true })
      const cur = doc()!
      const added = (label: string, id: string, patch: Partial<Snapshot>) => commit(label, patch, { ...selection([id], id), personOpen: true, personFocus: id })
      if (relation === 'parent') {
        const res = ops.addParent(cur, nid)
        if (res) added('Add parent', res.id, { nodes: res.doc.nodes, rootId: res.doc.rootId })
      } else {
        const res = relation === 'spouse' ? ops.addSpouse(cur.nodes, nid) : ops.addChild(cur.nodes, nid)
        added(relation === 'spouse' ? 'Add spouse' : 'Add child', res.id, { nodes: res.nodes })
      }
    },
    updatePerson: (id, { name, ...details }, session) => {
      const { map } = get()
      if (!map?.nodes[id]) return
      let nodes = name === undefined ? map.nodes : ops.patchNode(map.nodes, id, { text: name })
      if (Object.keys(details).length) nodes = ops.setPerson(nodes, id, details)
      commit('Edit person', { nodes }, {}, { key: `person:${id}:${session}`, mergeWindow: Infinity })
    },
    setMe: (id) => {
      const { map } = get()
      if (map) commit('Mark as me', { nodes: ops.setMe(map.nodes, id) })
    },
    updateMarriage: (spouseId, patch, session) => {
      const { map } = get()
      if (!map) return
      const nodes = ops.setMarriage(map.nodes, spouseId, patch)
      if (nodes !== map.nodes) commit('Edit marriage', { nodes }, {}, { key: `marriage:${spouseId}:${session}`, mergeWindow: Infinity })
    },
    updateUnionEnd: (spouseId, end, session) => {
      const { map } = get()
      if (!map) return
      const nodes = ops.setUnionEnd(map.nodes, spouseId, end)
      if (nodes !== map.nodes) commit(map.nodes[spouseId]!.marriage ? 'Edit divorce' : 'Edit separation', { nodes }, {}, { key: `union-end:${spouseId}:${session}`, mergeWindow: Infinity })
    },
    setOtherParent: (childId, coParentId) => {
      const { map } = get()
      if (!map) return
      const nodes = ops.setOtherParent(map.nodes, childId, coParentId)
      if (nodes !== map.nodes) commit('Change parents', { nodes })
    },
    setParents: (childId, union) => {
      const d = doc()
      if (!d) return
      const nodes = ops.setParents(d, childId, union)
      if (nodes !== d.nodes) commit('Change parents', { nodes })
    },
    setPersonOpen: (open) => set({ personOpen: open }),
    clearPersonFocus: () => set({ personFocus: null }),
    setTheme: (id) => {
      const { map } = get()
      if (map && map.themeId !== id) commit('Change theme', { themeId: id })
    },
    setLayout: (layout) => {
      const { map } = get()
      if (!map || map.layout === layout) return
      let nodes = map.nodes
      if (layout === 'manual') {
        const l = layoutFor(map)
        const positions: Record<string, Point> = {}
        for (const id of l.order) {
          const it = l.items[id]!
          if (id !== map.rootId && !it.floating) positions[id] = { x: it.x, y: it.y }
        }
        nodes = ops.applyMapLayout(docOf(map), 'manual', positions)
      } else {
        nodes = ops.applyMapLayout(docOf(map), layout)
      }
      commit('Change layout', { layout, nodes })
      requestAnimationFrame(() => get().fit(true))
    },
    setBranchLayout: (layout, id) => {
      const { map } = get()
      const nid = target(id)
      if (!map || !nid) return
      commit(layout ? 'Change branch layout' : 'Reset branch layout', { nodes: ops.setBranchLayout(map.nodes, nid, layout) })
    },
    setTitle: (title) => {
      const { map } = get()
      const t = title.trim() || 'Untitled mind map'
      if (map && map.title !== t) commit('Rename map', { title: t }, {}, { key: 'title' })
    },

    navigate: (dir) => {
      const { map, selectedId } = get()
      if (!map) return
      const layout = layoutFor(map)
      if (!selectedId || !layout.items[selectedId]) {
        set(selection([map.rootId], map.rootId))
        return
      }
      const cur = layout.items[selectedId]!
      const node = map.nodes[cur.id]!
      const go = (id: string | null | undefined) => {
        if (id) set(selection([id], id))
        return !!id
      }
      const visible = node.collapsed ? [] : node.children.filter((c) => layout.items[c])
      const toParent = cur.side === 'right' ? 'left' : cur.side === 'left' ? 'right' : cur.side === 'down' ? 'up' : cur.side === 'list' ? 'left' : null
      if (dir === toParent && cur.parentId && go(cur.parentId)) return

      // list layout: Up / Down walk through the visible topics in reading order
      if (cur.side === 'list' || (cur.dir === 'list' && !cur.parentId)) {
        if (dir === 'down' || dir === 'up') {
          const i = layout.order.indexOf(cur.id)
          if (go(layout.order[i + (dir === 'down' ? 1 : -1)])) return
        }
      }

      if (isFamily(map)) {
        const person = partnerOf(map.nodes, cur.id)
        if (dir === 'up' && go(bloodParentOf(map.nodes, cur.id) ?? bloodParentOf(map.nodes, person))) return
        if (dir === 'down') {
          const couple = cur.side === 'spouse' ? childrenOf(map.nodes, person).filter((c) => otherParentOf(map.nodes, c) === cur.id) : []
          const own = [...couple, ...childrenOf(map.nodes, cur.id)].filter((c) => layout.items[c])
          if (go(own[Math.floor((own.length - 1) / 2)])) return
        }
        if (dir === 'left' || dir === 'right') {
          // the neighbour in the same generation, spouses included
          const row = layout.order.filter((o) => layout.items[o]!.treeRoot === cur.treeRoot && layout.items[o]!.depth === cur.depth).sort((a, b) => layout.items[a]!.x - layout.items[b]!.x)
          if (go(row[row.indexOf(cur.id) + (dir === 'right' ? 1 : -1)])) return
        }
        go(nearestInDirection(layout, cur.id, dir))
        return
      }

      const middle = (ids: string[]) => ids[Math.floor((ids.length - 1) / 2)]
      if (cur.dir === 'both' && (dir === 'left' || dir === 'right')) {
        const side = visible.filter((c) => layout.items[c]!.side === dir)
        if (go(middle(side))) return
      } else {
        const toChild = cur.dir === 'right' || cur.dir === 'list' ? 'right' : cur.dir === 'left' ? 'left' : cur.dir === 'down' ? 'down' : null
        if (dir === toChild && go(cur.dir === 'list' ? visible[0] : middle(visible))) return
      }

      // siblings along the stacking axis
      const horizontal = cur.side === 'down'
      const axis = horizontal ? dir === 'left' || dir === 'right' : dir === 'up' || dir === 'down'
      if (axis && cur.parentId) {
        const sibs = map.nodes[cur.parentId]!.children.filter((c) => layout.items[c] && layout.items[c]!.side === cur.side)
        const sorted = [...sibs].sort((a, b) => (horizontal ? layout.items[a]!.x - layout.items[b]!.x : layout.items[a]!.y - layout.items[b]!.y))
        const forward = dir === 'down' || dir === 'right'
        if (go(sorted[sorted.indexOf(cur.id) + (forward ? 1 : -1)])) return
      }
      go(nearestInDirection(layout, cur.id, dir))
    },

    /* ----------------------- cross connections ------------------------ */
    startConnect: (fromId) => {
      const nid = target(fromId)
      if (!nid || !get().map?.nodes[nid]) return
      get().commitEdit()
      // two topics selected: connect them straight away
      const sel = get().selectedIds
      if (!fromId && sel.length === 2) {
        const [a, b] = sel as [string, string]
        const id = get().addConnection(a, b)
        if (id) set({ selectedConnectionId: id, selectedIds: [], selectedId: null })
        return
      }
      set({ connectMode: { fromId: nid } })
    },
    cancelConnect: () => set({ connectMode: null }),
    completeConnect: (toId) => {
      const cm = get().connectMode
      if (!cm) return
      set({ connectMode: null })
      if (cm.fromId === toId) return
      const id = get().addConnection(cm.fromId, toId)
      if (id) set({ selectedConnectionId: id, selectedIds: [], selectedId: null })
      else useUiStore.getState().toast('These topics are already connected')
    },
    addConnection: (fromId, toId, style) => {
      const d = doc()
      if (!d) return null
      const res = ops.addConnection(d, fromId, toId, style)
      if (!res) return null
      commit('Add connection', { connections: res.doc.connections })
      return res.id
    },
    updateConnection: (id, patch, key) => {
      const d = doc()
      if (!d) return
      commit('Edit connection', { connections: ops.updateConnection(d, id, patch).connections }, {}, { key: key ?? `conn:${id}` })
    },
    removeConnection: (id) => {
      const d = doc()
      if (!d) return
      commit('Delete connection', { connections: ops.removeConnection(d, id).connections }, { selectedConnectionId: null })
    },
    addBoundary: (ids) => {
      const d = doc()
      const list = ids ?? targets()
      if (!d || !list.length) return
      const res = ops.addBoundary(d, list)
      if (!res) {
        useUiStore.getState().toast('This branch already has a boundary')
        return
      }
      commit('Add boundary', { boundaries: res.doc.boundaries }, { selectedBoundaryId: res.id, selectedIds: [], selectedId: null })
    },
    updateBoundary: (id, patch, key) => {
      const d = doc()
      if (!d) return
      commit('Edit boundary', { boundaries: ops.updateBoundary(d, id, patch).boundaries }, {}, { key: key ?? `bound:${id}` })
    },
    removeBoundary: (id) => {
      const d = doc()
      if (!d) return
      commit('Delete boundary', { boundaries: ops.removeBoundary(d, id).boundaries }, { selectedBoundaryId: null })
    },

    /* ------------------------------ history ----------------------------- */
    undo: () => {
      const { history } = get()
      if (history.cursor > 0) applySnapshot(undoHistory(history).cursor)
    },
    redo: () => {
      const { history } = get()
      if (history.cursor < history.entries.length - 1) applySnapshot(redoHistory(history).cursor)
    },
    jumpTo: (index) => applySnapshot(index),

    /* ------------------------------- views ------------------------------ */
    setViewMode: (mode) => set({ viewMode: mode, editing: null, connectMode: null }),
    setFocusMode: (on) => set({ focusMode: on }),
    openSearch: () => set({ searchOpen: true }),
    closeSearch: () => set({ searchOpen: false, searchQuery: '', searchIndex: 0 }),
    setSearchQuery: (q) => {
      set({ searchQuery: q, searchIndex: 0 })
      const ids = searchMatches(get().map, q)
      if (ids[0]) revealAndFocus(ids[0])
    },
    stepSearch: (delta) => {
      const ids = searchMatches(get().map, get().searchQuery)
      if (!ids.length) return
      const i = (get().searchIndex + delta + ids.length) % ids.length
      set({ searchIndex: i })
      revealAndFocus(ids[i]!)
    },

    startPresentation: () => {
      const { map } = get()
      if (!map) return
      set({ presenting: true, presentIndex: 0, ...selection([], null), editing: null, searchOpen: false, connectMode: null })
      requestAnimationFrame(() => centerOnItem(map.rootId, true, 1))
    },
    stopPresentation: () => {
      set({ presenting: false })
      requestAnimationFrame(() => get().fit(true))
    },
    stepPresentation: (delta) => {
      const { map, presentIndex } = get()
      if (!map) return
      const order = layoutFor(map).order
      const i = Math.min(order.length - 1, Math.max(0, presentIndex + delta))
      set({ presentIndex: i })
      centerOnItem(order[i]!, true, 1.1)
    },
    setExportOpen: (open) => set({ exportOpen: open }),
    setShortcutsOpen: (open) => set({ shortcutsOpen: open }),
    setNotesFor: (id) => set({ notesFor: id }),
    setLinkFor: (id) => set({ linkFor: id }),
    setVersionsOpen: (open) => set({ versionsOpen: open }),

    saveVersion: async (label) => {
      const { map } = get()
      if (!map) return null
      try {
        const rev = await revisionRepository.create(map, 'manual', label?.trim() || `Version of ${new Date().toLocaleString()}`)
        noteRevisionBase(map)
        return rev
      } catch {
        useUiStore.getState().toast('Could not save the version (storage unavailable)')
        return null
      }
    },
    restoreRevision: async (rev) => {
      const { map } = get()
      if (!map) return
      // safety net: keep what is there now before replacing it
      await revisionRepository.create(map, 'auto', 'Before restoring a version').catch(() => undefined)
      const s = rev.snapshot
      commit('Restore version', { title: s.title, themeId: s.themeId, layout: s.layout, rootId: s.rootId, nodes: s.nodes, connections: s.connections, boundaries: s.boundaries }, { ...selection([], null), editing: null })
      requestAnimationFrame(() => get().fit(true))
    },

    patchMeta: (patch) => {
      const { map } = get()
      if (map) set({ map: { ...map, ...patch, updatedAt: patch.favorite !== undefined ? map.updatedAt : Date.now() } })
    },
  }
})

/* ------------------------------------------------------------------ */
/* Autosave wiring                                                     */
/* ------------------------------------------------------------------ */
let loadSeq = 0

useEditorStore.subscribe((state, prev) => {
  if (state.map && prev.map && state.map !== prev.map && state.map.id === prev.map.id) markDirty(state.map)
})
