import { create } from 'zustand'
import type { LayoutType, MindMap, NodeIcon, NodeStyle, ThemeId, ViewMode } from '@/types'
import { ensureSeeded, mapRepository } from '@/services/mapRepository'
import { layoutFor } from '@/features/editor/engine/layoutCache'
import * as ops from '@/features/editor/model/operations'
import { dfsOrder } from '@/utils/tree'

export interface Camera {
  x: number
  y: number
  k: number
}

interface Snapshot {
  title: string
  themeId: ThemeId
  layout: LayoutType
  nodes: MindMap['nodes']
}

export interface TimelineEntry {
  label: string
  at: number
  snap: Snapshot
}

export const ZOOM_MIN = 0.2
export const ZOOM_MAX = 3
const HISTORY_LIMIT = 100

const snapOf = (m: MindMap): Snapshot => ({ title: m.title, themeId: m.themeId, layout: m.layout, nodes: m.nodes })
const clampZoom = (k: number) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, k))

interface EditorState {
  map: MindMap | null
  status: 'idle' | 'loading' | 'ready' | 'missing'
  timeline: TimelineEntry[]
  cursor: number
  selectedId: string | null
  editing: { id: string; draft: string; isNew: boolean } | null
  viewMode: ViewMode
  focusMode: boolean
  presenting: boolean
  presentIndex: number
  searchOpen: boolean
  searchQuery: string
  searchIndex: number
  camera: Camera
  animateCamera: boolean
  viewport: { w: number; h: number }
  pendingFit: boolean
  exportOpen: boolean
  shortcutsOpen: boolean

  load: (id: string) => Promise<void>
  unload: () => void
  setViewport: (w: number, h: number) => void
  setCamera: (cam: Camera, animate?: boolean) => void
  zoomBy: (factor: number) => void
  zoomTo: (k: number) => void
  fit: (animate?: boolean) => void
  centerOn: (id: string, animate?: boolean, k?: number) => void
  recenter: () => void

  select: (id: string | null) => void
  startEdit: (id?: string | null, isNew?: boolean) => void
  setDraft: (text: string) => void
  commitEdit: () => void
  cancelEdit: () => void

  addChild: (parentId?: string | null) => void
  addSibling: (id?: string | null) => void
  deleteNode: (id?: string | null) => void
  duplicateNode: (id?: string | null) => void
  toggleCollapse: (id?: string | null) => void
  collapseBranch: (id: string, collapsed: boolean) => void
  setAllCollapsed: (collapsed: boolean) => void
  indent: (id?: string | null) => void
  outdent: (id?: string | null) => void
  updateStyle: (patch: Partial<NodeStyle>, ids?: string[]) => void
  resetStyle: (id?: string | null) => void
  setBranchColor: (id: string, color: string | null) => void
  setIcon: (icon: NodeIcon | null, id?: string | null) => void
  setTheme: (id: ThemeId) => void
  setLayout: (layout: LayoutType) => void
  setTitle: (title: string) => void
  navigate: (dir: 'up' | 'down' | 'left' | 'right') => void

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
  /** library-level fields (not undoable): favourite / trash */
  patchMeta: (patch: Partial<Pick<MindMap, 'favorite' | 'trashedAt'>>) => void
}

export function searchMatches(map: MindMap | null, query: string): string[] {
  const q = query.trim().toLowerCase()
  if (!map || !q) return []
  return dfsOrder(map.nodes, map.rootId).filter((id) => map.nodes[id]!.text.toLowerCase().includes(q))
}

export const useEditorStore = create<EditorState>((set, get) => {
  /** Record an undoable change. */
  const commit = (label: string, patch: Partial<Snapshot>, extra: Partial<EditorState> = {}) => {
    const { map, timeline, cursor } = get()
    if (!map) return
    const next: MindMap = { ...map, ...patch, updatedAt: Date.now() }
    const tl = [...timeline.slice(0, cursor + 1), { label, at: Date.now(), snap: snapOf(next) }].slice(-HISTORY_LIMIT)
    set({ map: next, timeline: tl, cursor: tl.length - 1, ...extra })
  }

  const applySnapshot = (index: number) => {
    const { map, timeline, selectedId } = get()
    const entry = timeline[index]
    if (!map || !entry) return
    const next: MindMap = { ...map, ...entry.snap, updatedAt: Date.now() }
    set({
      map: next,
      cursor: index,
      editing: null,
      selectedId: selectedId && next.nodes[selectedId] ? selectedId : next.rootId,
    })
  }

  /** Drop the latest timeline entry (used when a freshly added topic is left empty). */
  const discardLast = () => {
    const { timeline, cursor } = get()
    if (cursor <= 0) return
    set({ timeline: timeline.slice(0, cursor) })
    applySnapshot(cursor - 1)
  }

  const target = (id?: string | null) => id ?? get().selectedId

  const moveCamera = (cam: Camera, animate: boolean) => set({ camera: cam, animateCamera: animate })

  const centerOnItem = (id: string, animate: boolean, k?: number) => {
    const { map, viewport, camera } = get()
    if (!map) return
    const item = layoutFor(map).items[id]
    if (!item) return
    const kk = clampZoom(k ?? camera.k)
    moveCamera({ k: kk, x: viewport.w / 2 - (item.x + item.w / 2) * kk, y: viewport.h / 2 - (item.y + item.h / 2) * kk }, animate)
  }

  return {
    map: null,
    status: 'idle',
    timeline: [],
    cursor: 0,
    selectedId: null,
    editing: null,
    viewMode: 'map',
    focusMode: false,
    presenting: false,
    presentIndex: 0,
    searchOpen: false,
    searchQuery: '',
    searchIndex: 0,
    camera: { x: 0, y: 0, k: 1 },
    animateCamera: false,
    viewport: { w: 0, h: 0 },
    pendingFit: true,
    exportOpen: false,
    shortcutsOpen: false,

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
      set({
        map,
        status: 'ready',
        timeline: [{ label: 'Opened map', at: Date.now(), snap: snapOf(map) }],
        cursor: 0,
        selectedId: null,
        editing: null,
        viewMode: 'map',
        focusMode: false,
        presenting: false,
        searchOpen: false,
        searchQuery: '',
        pendingFit: true,
      })
    },
    unload: () => {
      loadSeq++
      void flushSave()
      set({ map: null, status: 'idle', timeline: [], cursor: 0, selectedId: null, editing: null, presenting: false })
    },

    setViewport: (w, h) => set({ viewport: { w, h } }),
    setCamera: (cam, animate = false) => moveCamera(cam, animate),
    zoomBy: (factor) => {
      const { camera, viewport } = get()
      const k = clampZoom(camera.k * factor)
      const cx = viewport.w / 2
      const cy = viewport.h / 2
      const wx = (cx - camera.x) / camera.k
      const wy = (cy - camera.y) / camera.k
      moveCamera({ k, x: cx - wx * k, y: cy - wy * k }, true)
    },
    zoomTo: (k) => {
      const { camera, viewport } = get()
      const kk = clampZoom(k)
      const cx = viewport.w / 2
      const cy = viewport.h / 2
      const wx = (cx - camera.x) / camera.k
      const wy = (cy - camera.y) / camera.k
      moveCamera({ k: kk, x: cx - wx * kk, y: cy - wy * kk }, true)
    },
    fit: (animate = true) => {
      const { map, viewport } = get()
      if (!map || !viewport.w) return
      const { bounds } = layoutFor(map)
      const bw = bounds.maxX - bounds.minX
      const bh = bounds.maxY - bounds.minY
      const small = viewport.w < 640
      const padX = small ? 24 : 96
      const padTop = small ? 112 : 96
      const padBottom = small ? 88 : 96
      const k = clampZoom(Math.min((viewport.w - padX * 2) / bw, (viewport.h - padTop - padBottom) / bh, 1.25))
      const cx = (bounds.minX + bounds.maxX) / 2
      const cy = (bounds.minY + bounds.maxY) / 2
      moveCamera({ k, x: viewport.w / 2 - cx * k, y: padTop + (viewport.h - padTop - padBottom) / 2 - cy * k }, animate)
      set({ pendingFit: false })
    },
    centerOn: (id, animate = true, k) => centerOnItem(id, animate, k),
    recenter: () => {
      const { map } = get()
      if (map) centerOnItem(map.rootId, true)
    },

    select: (id) => {
      const { editing } = get()
      if (editing && editing.id !== id) get().commitEdit()
      set({ selectedId: id })
    },
    startEdit: (id, isNew = false) => {
      const { map } = get()
      const nid = target(id)
      if (!map || !nid || !map.nodes[nid]) return
      set({ selectedId: nid, editing: { id: nid, draft: map.nodes[nid]!.text, isNew } })
    },
    setDraft: (text) => {
      const e = get().editing
      if (e) set({ editing: { ...e, draft: text } })
    },
    commitEdit: () => {
      const { editing, map } = get()
      if (!editing || !map) return
      const node = map.nodes[editing.id]
      set({ editing: null })
      if (!node) return
      const text = editing.draft.replace(/\s+$/g, '')
      if (editing.isNew) {
        if (!text) {
          // an empty new topic is discarded
          discardLast()
          return
        }
        const { timeline, cursor } = get()
        const nodes = ops.patchNode(map.nodes, editing.id, { text })
        const entry = timeline[cursor]!
        const tl = timeline.map((e, i) => (i === cursor ? { ...entry, snap: { ...entry.snap, nodes } } : e))
        set({ map: { ...map, nodes, updatedAt: Date.now() }, timeline: tl })
        return
      }
      if (text !== node.text && text) commit('Edit topic', { nodes: ops.patchNode(map.nodes, editing.id, { text }) })
    },
    cancelEdit: () => {
      const { editing } = get()
      if (!editing) return
      set({ editing: null })
      if (editing.isNew) discardLast()
    },

    addChild: (parentId) => {
      const { map } = get()
      const pid = target(parentId) ?? map?.rootId
      if (!map || !pid || !map.nodes[pid]) return
      get().commitEdit()
      const cur = get().map
      if (!cur || !cur.nodes[pid]) return // the node vanished (e.g. an empty new topic was discarded)
      const res = ops.addChild(cur.nodes, pid)
      commit('Add topic', { nodes: res.nodes }, { selectedId: res.id, editing: { id: res.id, draft: '', isNew: true } })
      requestAnimationFrame(() => centerIfOffscreen(res.id))
    },
    addSibling: (id) => {
      const { map } = get()
      const nid = target(id) ?? map?.rootId
      if (!map || !nid || !map.nodes[nid]) return
      get().commitEdit()
      const cur = get().map
      if (!cur || !cur.nodes[nid]) return
      const res = ops.addSibling(cur.nodes, nid)
      commit('Add topic', { nodes: res.nodes }, { selectedId: res.id, editing: { id: res.id, draft: '', isNew: true } })
      requestAnimationFrame(() => centerIfOffscreen(res.id))
    },
    deleteNode: (id) => {
      const { map } = get()
      const nid = target(id)
      if (!map || !nid) return
      const res = ops.removeNode(map.nodes, nid)
      if (!res) return
      commit('Delete topic', { nodes: res.nodes }, { selectedId: res.next, editing: null })
    },
    duplicateNode: (id) => {
      const { map } = get()
      const nid = target(id)
      if (!map || !nid) return
      const res = ops.duplicateNode(map.nodes, nid)
      if (res) commit('Duplicate topic', { nodes: res.nodes }, { selectedId: res.id })
    },
    toggleCollapse: (id) => {
      const { map } = get()
      const nid = target(id)
      const node = nid ? map?.nodes[nid] : undefined
      if (!map || !nid || !node || !node.children.length) return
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
      const nodes = ops.setCollapsedDeep(map.nodes, map.rootId, collapsed, false)
      commit(collapsed ? 'Collapse all' : 'Expand all', { nodes })
      requestAnimationFrame(() => get().fit(true))
    },
    indent: (id) => {
      const { map } = get()
      const nid = target(id)
      if (!map || !nid) return
      const nodes = ops.indentNode(map.nodes, nid)
      if (nodes) commit('Indent topic', { nodes })
    },
    outdent: (id) => {
      const { map } = get()
      const nid = target(id)
      if (!map || !nid) return
      const nodes = ops.outdentNode(map.nodes, nid)
      if (nodes) commit('Outdent topic', { nodes })
    },
    updateStyle: (patch, ids) => {
      const { map } = get()
      const list = ids ?? (get().selectedId ? [get().selectedId!] : [])
      if (!map || !list.length) return
      commit('Change style', { nodes: ops.patchStyle(map.nodes, list, patch) })
    },
    resetStyle: (id) => {
      const { map } = get()
      const nid = target(id)
      if (!map || !nid) return
      const node = map.nodes[nid]!
      const next = { ...node }
      delete next.style
      delete next.branchColor
      commit('Reset style', { nodes: { ...map.nodes, [nid]: next } })
    },
    setBranchColor: (id, color) => {
      const { map } = get()
      if (!map) return
      const node = { ...map.nodes[id]! }
      if (color) node.branchColor = color
      else delete node.branchColor
      commit('Change branch colour', { nodes: { ...map.nodes, [id]: node } })
    },
    setIcon: (icon, id) => {
      const { map } = get()
      const nid = target(id)
      if (!map || !nid) return
      commit(icon ? 'Set icon' : 'Remove icon', { nodes: ops.setIcon(map.nodes, nid, icon) })
    },
    setTheme: (id) => {
      const { map } = get()
      if (map && map.themeId !== id) commit('Change theme', { themeId: id })
    },
    setLayout: (layout) => {
      const { map } = get()
      if (!map || map.layout === layout) return
      commit('Change layout', { layout })
      requestAnimationFrame(() => get().fit(true))
    },
    setTitle: (title) => {
      const { map } = get()
      const t = title.trim() || 'Untitled mind map'
      if (map && map.title !== t) commit('Rename map', { title: t })
    },
    navigate: (dir) => {
      const { map, selectedId } = get()
      if (!map) return
      const layout = layoutFor(map)
      const cur = layout.items[selectedId ?? map.rootId]
      if (!cur) return
      if (!selectedId) {
        set({ selectedId: map.rootId })
        return
      }
      const vertical = layout.layout === 'org'
      const toParent = vertical ? 'up' : cur.side === 'left' ? 'right' : 'left'
      const toChild = vertical ? 'down' : cur.side === 'left' ? 'left' : 'right'
      const node = map.nodes[cur.id]!
      if (dir === toParent) {
        if (cur.parentId) set({ selectedId: cur.parentId })
        return
      }
      if (dir === toChild || (cur.side === 'center' && !vertical && (dir === 'left' || dir === 'right'))) {
        const visible = node.collapsed ? [] : node.children
        if (cur.side === 'center' && !vertical) {
          const pick = visible.filter((c) => layout.items[c]?.side === dir)
          if (pick.length) set({ selectedId: pick[Math.floor((pick.length - 1) / 2)]! })
          return
        }
        if (visible.length) set({ selectedId: visible[Math.floor((visible.length - 1) / 2)]! })
        return
      }
      // up/down (or left/right in org layout) among siblings of the same side
      const forward = dir === 'down' || (vertical && dir === 'right')
      const siblings = cur.parentId ? layout.order.filter((i) => layout.items[i]!.parentId === cur.parentId && layout.items[i]!.side === cur.side) : []
      const sorted = [...siblings].sort((a, b) => (vertical ? layout.items[a]!.x - layout.items[b]!.x : layout.items[a]!.y - layout.items[b]!.y))
      const at = sorted.indexOf(cur.id)
      const next = sorted[at + (forward ? 1 : -1)]
      if (next) set({ selectedId: next })
    },

    undo: () => {
      const { cursor } = get()
      if (cursor > 0) applySnapshot(cursor - 1)
    },
    redo: () => {
      const { cursor, timeline } = get()
      if (cursor < timeline.length - 1) applySnapshot(cursor + 1)
    },
    jumpTo: (index) => applySnapshot(index),

    setViewMode: (mode) => set({ viewMode: mode, editing: null }),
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
      set({ presenting: true, presentIndex: 0, selectedId: null, editing: null, searchOpen: false })
      requestAnimationFrame(() => centerOnItem(map.rootId, true, 1))
    },
    stopPresentation: () => {
      set({ presenting: false })
      requestAnimationFrame(() => get().fit(true))
    },
    setExportOpen: (open) => set({ exportOpen: open }),
    setShortcutsOpen: (open) => set({ shortcutsOpen: open }),
    patchMeta: (patch) => {
      const { map } = get()
      if (map) set({ map: { ...map, ...patch, updatedAt: patch.favorite !== undefined ? map.updatedAt : Date.now() } })
    },
    stepPresentation: (delta) => {
      const { map, presentIndex } = get()
      if (!map) return
      const order = layoutFor(map).order
      const i = Math.min(order.length - 1, Math.max(0, presentIndex + delta))
      set({ presentIndex: i })
      centerOnItem(order[i]!, true, 1.1)
    },
  }

  function revealAndFocus(id: string) {
    const { map } = get()
    if (!map) return
    const nodes = ops.revealNode(map.nodes, id)
    if (nodes !== map.nodes) set({ map: { ...map, nodes } })
    set({ selectedId: id })
    requestAnimationFrame(() => centerOnItem(id, true))
  }

  /** Pan only when the freshly created topic is outside the visible area. */
  function centerIfOffscreen(id: string) {
    const { map, camera, viewport } = get()
    if (!map || !viewport.w) return
    const it = layoutFor(map).items[id]
    if (!it) return
    const sx = camera.x + it.x * camera.k
    const sy = camera.y + it.y * camera.k
    const m = 80
    if (sx < m || sy < m + 40 || sx + it.w * camera.k > viewport.w - m || sy + it.h * camera.k > viewport.h - m) centerOnItem(id, true)
  }
})

/* ------------------------------------------------------------------ */
/* Autosave (debounced) — everything is stored locally in IndexedDB.   */
/* ------------------------------------------------------------------ */
let loadSeq = 0
let saveTimer: ReturnType<typeof setTimeout> | undefined
let dirty: MindMap | null = null

export async function flushSave(): Promise<void> {
  clearTimeout(saveTimer)
  const m = dirty
  dirty = null
  if (m) await mapRepository.put(m)
}

useEditorStore.subscribe((state, prev) => {
  if (state.map && prev.map && state.map !== prev.map && state.map.id === prev.map.id) {
    dirty = state.map
    clearTimeout(saveTimer)
    saveTimer = setTimeout(() => void flushSave(), 450)
  }
})

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => void flushSave())
}
