import { create } from 'zustand'

/** Multi-selection of maps in the library (Home, Mind maps, Favorites, Recents, Trash, search). */
interface SelectionState {
  ids: string[]
  /** last toggled map: the start of a Shift-range */
  anchor: string | null
  /** ids currently on screen, in display order (registered by the collection) */
  order: string[]
  setOrder: (order: string[]) => void
  toggle: (id: string) => void
  /** Shift-click: select everything between the anchor and `id`. */
  range: (id: string) => void
  selectAll: () => void
  clear: () => void
}

export const useSelectionStore = create<SelectionState>((set, get) => ({
  ids: [],
  anchor: null,
  order: [],
  setOrder: (order) => {
    const cur = get()
    // forget selected maps that are no longer shown (deleted, moved, filtered out)
    const shown = new Set(order)
    const ids = cur.ids.filter((id) => shown.has(id))
    const same = order.length === cur.order.length && order.every((id, i) => id === cur.order[i])
    if (!same || ids.length !== cur.ids.length) set({ order, ids, anchor: ids.includes(cur.anchor ?? '') ? cur.anchor : null })
  },
  toggle: (id) => {
    const { ids } = get()
    set({ ids: ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id], anchor: id })
  },
  range: (id) => {
    const { order, anchor, ids } = get()
    const from = anchor ? order.indexOf(anchor) : -1
    const to = order.indexOf(id)
    if (from < 0 || to < 0) {
      set({ ids: ids.includes(id) ? ids : [...ids, id], anchor: id })
      return
    }
    const [a, b] = from < to ? [from, to] : [to, from]
    set({ ids: [...new Set([...ids, ...order.slice(a, b + 1)])] })
  },
  selectAll: () => set((s) => ({ ids: [...s.order] })),
  clear: () => set({ ids: [], anchor: null }),
}))
