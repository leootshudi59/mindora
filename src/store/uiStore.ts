import { create } from 'zustand'
import { uid } from '@/utils/id'

export type LibraryView = 'grid' | 'list'
export type LibrarySort = 'modified' | 'name' | 'created'

export interface Toast {
  id: string
  message: string
  actionLabel?: string
  onAction?: () => void
}

interface UiState {
  libraryView: LibraryView
  librarySort: LibrarySort
  sidebarOpen: boolean
  toasts: Toast[]
  setLibraryView: (v: LibraryView) => void
  setLibrarySort: (s: LibrarySort) => void
  setSidebarOpen: (open: boolean) => void
  toast: (message: string, opts?: { actionLabel?: string; onAction?: () => void; duration?: number }) => void
  dismissToast: (id: string) => void
}

const read = <T extends string>(key: string, fallback: T): T => {
  try {
    return (localStorage.getItem(key) as T | null) ?? fallback
  } catch {
    return fallback
  }
}
const write = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value)
  } catch {
    /* storage unavailable (private mode) — preference just isn't remembered */
  }
}

export const useUiStore = create<UiState>((set, get) => ({
  libraryView: read<LibraryView>('mindora:view', 'grid'),
  librarySort: read<LibrarySort>('mindora:sort', 'modified'),
  sidebarOpen: false,
  toasts: [],
  setLibraryView: (v) => {
    write('mindora:view', v)
    set({ libraryView: v })
  },
  setLibrarySort: (s) => {
    write('mindora:sort', s)
    set({ librarySort: s })
  },
  setSidebarOpen: (open) => set({ sidebarOpen: open }),
  toast: (message, opts = {}) => {
    const id = uid('t')
    set((s) => ({ toasts: [...s.toasts, { id, message, actionLabel: opts.actionLabel, onAction: opts.onAction }] }))
    setTimeout(() => get().dismissToast(id), opts.duration ?? 5000)
  },
  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}))
