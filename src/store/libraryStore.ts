import { create } from 'zustand'
import type { Folder, MindMap } from '@/types'
import { ensureSeeded, folderRepository, mapRepository } from '@/services/mapRepository'
import { uid } from '@/utils/id'
import { cloneMap, createEmptyMap } from '@/utils/tree'

interface LibraryState {
  maps: MindMap[]
  folders: Folder[]
  loaded: boolean
  load: () => Promise<void>
  createMap: (init: { title: string; folderId: string | null }) => Promise<MindMap>
  renameMap: (id: string, title: string) => Promise<void>
  duplicateMap: (id: string) => Promise<MindMap | undefined>
  moveMap: (id: string, folderId: string | null) => Promise<void>
  toggleFavorite: (id: string) => Promise<void>
  trashMap: (id: string) => Promise<void>
  restoreMap: (id: string) => Promise<void>
  deleteMapForever: (id: string) => Promise<void>
  createFolder: (name: string, parentId: string | null) => Promise<Folder>
  renameFolder: (id: string, name: string) => Promise<void>
  trashFolder: (id: string) => Promise<void>
  restoreFolder: (id: string) => Promise<void>
  deleteFolderForever: (id: string) => Promise<void>
  emptyTrash: () => Promise<void>
}

/** ids of a folder and all of its descendant folders */
export function folderSubtreeIds(folders: Folder[], id: string): string[] {
  const out = [id]
  for (let i = 0; i < out.length; i++) {
    for (const f of folders) if (f.parentId === out[i]) out.push(f.id)
  }
  return out
}

export const useLibraryStore = create<LibraryState>((set, get) => {
  const patchMap = async (id: string, patch: Partial<MindMap>, touch = true) => {
    const cur = get().maps.find((m) => m.id === id)
    if (!cur) return
    const next = { ...cur, ...patch, ...(touch ? { updatedAt: Date.now() } : {}) }
    set((s) => ({ maps: s.maps.map((m) => (m.id === id ? next : m)) }))
    await mapRepository.put(next)
  }

  return {
    maps: [],
    folders: [],
    loaded: false,

    load: async () => {
      await ensureSeeded()
      const [maps, folders] = await Promise.all([mapRepository.all(), folderRepository.all()])
      set({ maps, folders, loaded: true })
    },

    createMap: async ({ title, folderId }) => {
      const map = createEmptyMap({ title, folderId })
      set((s) => ({ maps: [map, ...s.maps] }))
      await mapRepository.put(map)
      return map
    },

    renameMap: (id, title) => patchMap(id, { title: title.trim() || 'Untitled mind map' }),

    duplicateMap: async (id) => {
      const src = get().maps.find((m) => m.id === id)
      if (!src) return undefined
      const copy = cloneMap(src)
      set((s) => ({ maps: [copy, ...s.maps] }))
      await mapRepository.put(copy)
      return copy
    },

    moveMap: (id, folderId) => patchMap(id, { folderId }, false),
    toggleFavorite: (id) => patchMap(id, { favorite: !get().maps.find((m) => m.id === id)?.favorite }, false),
    trashMap: (id) => patchMap(id, { trashedAt: Date.now() }, false),
    restoreMap: async (id) => {
      const m = get().maps.find((x) => x.id === id)
      // a map restored from a trashed folder goes back to the library root
      const parent = m?.folderId ? get().folders.find((f) => f.id === m.folderId) : undefined
      await patchMap(id, { trashedAt: null, ...(parent && parent.trashedAt ? { folderId: null } : {}) }, false)
    },
    deleteMapForever: async (id) => {
      set((s) => ({ maps: s.maps.filter((m) => m.id !== id) }))
      await mapRepository.remove([id])
    },

    createFolder: async (name, parentId) => {
      const folder: Folder = { id: uid('f'), name: name.trim() || 'New folder', parentId, createdAt: Date.now(), trashedAt: null }
      set((s) => ({ folders: [...s.folders, folder] }))
      await folderRepository.put(folder)
      return folder
    },
    renameFolder: async (id, name) => {
      const cur = get().folders.find((f) => f.id === id)
      if (!cur) return
      const next = { ...cur, name: name.trim() || cur.name }
      set((s) => ({ folders: s.folders.map((f) => (f.id === id ? next : f)) }))
      await folderRepository.put(next)
    },
    trashFolder: async (id) => {
      const ids = new Set(folderSubtreeIds(get().folders, id))
      const now = Date.now()
      const folders = get().folders.map((f) => (ids.has(f.id) && !f.trashedAt ? { ...f, trashedAt: now } : f))
      const maps = get().maps.map((m) => (m.folderId && ids.has(m.folderId) && !m.trashedAt ? { ...m, trashedAt: now } : m))
      set({ folders, maps })
      await Promise.all([folderRepository.bulkPut(folders.filter((f) => ids.has(f.id))), mapRepository.bulkPut(maps.filter((m) => m.folderId && ids.has(m.folderId)))])
    },
    restoreFolder: async (id) => {
      const ids = new Set(folderSubtreeIds(get().folders, id))
      const target = get().folders.find((f) => f.id === id)
      const parentTrashed = target?.parentId ? get().folders.find((f) => f.id === target.parentId)?.trashedAt : null
      const folders = get().folders.map((f) =>
        ids.has(f.id) ? { ...f, trashedAt: null, ...(f.id === id && parentTrashed ? { parentId: null } : {}) } : f,
      )
      const maps = get().maps.map((m) => (m.folderId && ids.has(m.folderId) ? { ...m, trashedAt: null } : m))
      set({ folders, maps })
      await Promise.all([folderRepository.bulkPut(folders.filter((f) => ids.has(f.id))), mapRepository.bulkPut(maps.filter((m) => m.folderId && ids.has(m.folderId)))])
    },
    deleteFolderForever: async (id) => {
      const ids = new Set(folderSubtreeIds(get().folders, id))
      const delMaps = get().maps.filter((m) => m.folderId && ids.has(m.folderId)).map((m) => m.id)
      set((s) => ({ folders: s.folders.filter((f) => !ids.has(f.id)), maps: s.maps.filter((m) => !delMaps.includes(m.id)) }))
      await Promise.all([folderRepository.remove([...ids]), mapRepository.remove(delMaps)])
    },

    emptyTrash: async () => {
      const { maps, folders } = get()
      const delMaps = maps.filter((m) => m.trashedAt).map((m) => m.id)
      const delFolders = folders.filter((f) => f.trashedAt).map((f) => f.id)
      set({ maps: maps.filter((m) => !m.trashedAt), folders: folders.filter((f) => !f.trashedAt) })
      await Promise.all([mapRepository.remove(delMaps), folderRepository.remove(delFolders)])
    },
  }
})
