import { create } from 'zustand'
import type { MindMap, MindMapFolder } from '@/types'
import { applyBackup, type RestoreResult } from '@/services/backup'
import { describeStorageError, ensureSeeded, folderRepository, mapRepository } from '@/services/mapRepository'
import { getTemplate, instantiateTemplate } from '@/services/templates'
import type { LibraryBackup } from '@/features/export/importers'
import type { PortableAssets } from '@/features/media/portable'
import { cleanUnusedAssets, installAssets } from '@/services/assets'
import { uid } from '@/utils/id'
import { cloneMap, createEmptyMap } from '@/utils/tree'
import { useUiStore } from './uiStore'

interface LibraryState {
  maps: MindMap[]
  folders: MindMapFolder[]
  loaded: boolean
  load: () => Promise<void>
  createMap: (init: { title: string; folderId: string | null; templateId?: string | null }) => Promise<MindMap>
  renameMap: (id: string, title: string) => Promise<void>
  duplicateMap: (id: string) => Promise<MindMap | undefined>
  moveMap: (id: string, folderId: string | null) => Promise<void>
  toggleFavorite: (id: string) => Promise<void>
  trashMap: (id: string) => Promise<void>
  restoreMap: (id: string) => Promise<void>
  deleteMapForever: (id: string) => Promise<void>
  /** bulk versions — one state update, one transaction */
  moveMaps: (ids: string[], folderId: string | null) => Promise<void>
  trashMaps: (ids: string[]) => Promise<void>
  restoreMaps: (ids: string[]) => Promise<void>
  deleteMapsForever: (ids: string[]) => Promise<void>
  duplicateMaps: (ids: string[]) => Promise<MindMap[]>
  setFavorite: (ids: string[], favorite: boolean) => Promise<void>
  createFolder: (name: string, parentId: string | null) => Promise<MindMapFolder>
  renameFolder: (id: string, name: string) => Promise<void>
  moveFolder: (id: string, parentId: string | null) => Promise<boolean>
  trashFolder: (id: string) => Promise<void>
  restoreFolder: (id: string) => Promise<void>
  deleteFolderForever: (id: string) => Promise<void>
  emptyTrash: () => Promise<void>
  importMaps: (imported: Array<{ map: MindMap; assets?: PortableAssets }>, folderId: string | null) => Promise<void>
  restoreBackup: (backup: LibraryBackup, mode: 'merge' | 'replace') => Promise<RestoreResult | null>
}

/** ids of a folder and all of its descendant folders */
export function folderSubtreeIds(folders: MindMapFolder[], id: string): string[] {
  const out = [id]
  for (let i = 0; i < out.length; i++) {
    for (const f of folders) if (f.parentId === out[i]) out.push(f.id)
  }
  return out
}

let cleaned = false

export const useLibraryStore = create<LibraryState>((set, get) => {
  /**
   * Runs a persistence step. The UI is updated optimistically; if IndexedDB refuses the write
   * (quota, blocked storage…) the user is told why and the list is re-read so it never shows
   * something that was not saved.
   */
  const persist = async (work: () => Promise<unknown>): Promise<boolean> => {
    try {
      await work()
      return true
    } catch (e) {
      useUiStore.getState().toast(describeStorageError(e), { duration: 9000 })
      try {
        const [maps, folders] = await Promise.all([mapRepository.all(), folderRepository.all()])
        set({ maps, folders })
      } catch {
        /* storage entirely unavailable: keep the in-memory state */
      }
      return false
    }
  }

  const patchMaps = async (ids: string[], patch: (m: MindMap) => Partial<MindMap>, touch = true) => {
    const want = new Set(ids)
    const now = Date.now()
    const changed: MindMap[] = []
    const maps = get().maps.map((m) => {
      if (!want.has(m.id)) return m
      const next = { ...m, ...patch(m), ...(touch ? { updatedAt: now } : {}) }
      changed.push(next)
      return next
    })
    if (!changed.length) return
    set({ maps })
    await persist(() => mapRepository.bulkPut(changed))
  }

  return {
    maps: [],
    folders: [],
    loaded: false,

    load: async () => {
      await ensureSeeded()
      const [maps, folders] = await Promise.all([mapRepository.all(), folderRepository.all()])
      set({ maps, folders, loaded: true })
      if (!cleaned) {
        cleaned = true // once per visit, when there is nothing better to do
        setTimeout(() => void cleanUnusedAssets().catch(() => undefined), 5000)
      }
    },

    createMap: async ({ title, folderId, templateId }) => {
      const tpl = templateId ? getTemplate(templateId) : undefined
      const map = tpl ? instantiateTemplate(tpl, { title: title === 'Untitled mind map' ? tpl.name : title, folderId }) : createEmptyMap({ title, folderId })
      set((s) => ({ maps: [map, ...s.maps] }))
      await persist(() => mapRepository.put(map))
      return map
    },

    renameMap: (id, title) => patchMaps([id], () => ({ title: title.trim() || 'Untitled mind map' })),

    duplicateMap: async (id) => (await get().duplicateMaps([id]))[0],
    duplicateMaps: async (ids) => {
      const copies = ids.map((id) => get().maps.find((m) => m.id === id)).filter((m): m is MindMap => !!m).map((m) => cloneMap(m))
      if (!copies.length) return []
      set((s) => ({ maps: [...copies, ...s.maps] }))
      await persist(() => mapRepository.bulkPut(copies))
      return copies
    },

    moveMap: (id, folderId) => patchMaps([id], () => ({ folderId }), false),
    moveMaps: (ids, folderId) => patchMaps(ids, () => ({ folderId }), false),
    toggleFavorite: (id) => patchMaps([id], (m) => ({ favorite: !m.favorite }), false),
    setFavorite: (ids, favorite) => patchMaps(ids, () => ({ favorite }), false),
    trashMap: (id) => patchMaps([id], () => ({ trashedAt: Date.now() }), false),
    trashMaps: (ids) => patchMaps(ids, () => ({ trashedAt: Date.now() }), false),
    restoreMap: (id) => get().restoreMaps([id]),
    restoreMaps: (ids) =>
      // a map restored from a trashed folder goes back to the library root
      patchMaps(
        ids,
        (m) => {
          const parent = m.folderId ? get().folders.find((f) => f.id === m.folderId) : undefined
          return { trashedAt: null, ...(parent && parent.trashedAt ? { folderId: null } : {}) }
        },
        false,
      ),
    deleteMapForever: (id) => get().deleteMapsForever([id]),
    deleteMapsForever: async (ids) => {
      const gone = new Set(ids)
      set((s) => ({ maps: s.maps.filter((m) => !gone.has(m.id)) }))
      await persist(() => mapRepository.remove(ids))
    },

    createFolder: async (name, parentId) => {
      const folder: MindMapFolder = { id: uid('f'), name: name.trim() || 'New folder', parentId, createdAt: Date.now(), trashedAt: null }
      set((s) => ({ folders: [...s.folders, folder] }))
      await persist(() => folderRepository.put(folder))
      return folder
    },
    renameFolder: async (id, name) => {
      const cur = get().folders.find((f) => f.id === id)
      if (!cur) return
      const next = { ...cur, name: name.trim() || cur.name }
      set((s) => ({ folders: s.folders.map((f) => (f.id === id ? next : f)) }))
      await persist(() => folderRepository.put(next))
    },
    /** Moves a folder under another one (or to the root). Refuses to move a folder into itself or its own subfolders. */
    moveFolder: async (id, parentId) => {
      const cur = get().folders.find((f) => f.id === id)
      if (!cur || (cur.parentId ?? null) === parentId) return false
      if (parentId && folderSubtreeIds(get().folders, id).includes(parentId)) return false
      const next = { ...cur, parentId }
      set((s) => ({ folders: s.folders.map((f) => (f.id === id ? next : f)) }))
      return persist(() => folderRepository.put(next))
    },
    trashFolder: async (id) => {
      const ids = new Set(folderSubtreeIds(get().folders, id))
      const now = Date.now()
      const folders = get().folders.map((f) => (ids.has(f.id) && !f.trashedAt ? { ...f, trashedAt: now } : f))
      const maps = get().maps.map((m) => (m.folderId && ids.has(m.folderId) && !m.trashedAt ? { ...m, trashedAt: now } : m))
      set({ folders, maps })
      await persist(() => Promise.all([folderRepository.bulkPut(folders.filter((f) => ids.has(f.id))), mapRepository.bulkPut(maps.filter((m) => m.folderId && ids.has(m.folderId)))]))
    },
    restoreFolder: async (id) => {
      const ids = new Set(folderSubtreeIds(get().folders, id))
      const target = get().folders.find((f) => f.id === id)
      const parentTrashed = target?.parentId ? get().folders.find((f) => f.id === target.parentId)?.trashedAt : null
      const folders = get().folders.map((f) => (ids.has(f.id) ? { ...f, trashedAt: null, ...(f.id === id && parentTrashed ? { parentId: null } : {}) } : f))
      const maps = get().maps.map((m) => (m.folderId && ids.has(m.folderId) ? { ...m, trashedAt: null } : m))
      set({ folders, maps })
      await persist(() => Promise.all([folderRepository.bulkPut(folders.filter((f) => ids.has(f.id))), mapRepository.bulkPut(maps.filter((m) => m.folderId && ids.has(m.folderId)))]))
    },
    deleteFolderForever: async (id) => {
      const ids = new Set(folderSubtreeIds(get().folders, id))
      const delMaps = get().maps.filter((m) => m.folderId && ids.has(m.folderId)).map((m) => m.id)
      set((s) => ({ folders: s.folders.filter((f) => !ids.has(f.id)), maps: s.maps.filter((m) => !delMaps.includes(m.id)) }))
      await persist(() => Promise.all([folderRepository.remove([...ids]), mapRepository.remove(delMaps)]))
    },

    emptyTrash: async () => {
      const { maps, folders } = get()
      const delMaps = maps.filter((m) => m.trashedAt).map((m) => m.id)
      const delFolders = folders.filter((f) => f.trashedAt).map((f) => f.id)
      set({ maps: maps.filter((m) => !m.trashedAt), folders: folders.filter((f) => !f.trashedAt) })
      await persist(() => Promise.all([mapRepository.remove(delMaps), folderRepository.remove(delFolders)]))
    },

    importMaps: async (imported, folderId) => {
      let maps = imported.map((i) => ({ ...i.map, folderId }))
      await persist(async () => {
        maps = await Promise.all(maps.map((m, i) => installAssets(m, imported[i]!.assets)))
        set((s) => ({ maps: [...maps, ...s.maps] }))
        await mapRepository.bulkPut(maps)
      })
    },
    restoreBackup: async (backup, mode) => {
      try {
        const res = await applyBackup(backup, mode)
        await get().load()
        return res
      } catch (e) {
        useUiStore.getState().toast(`${describeStorageError(e)} Nothing was changed.`, { duration: 9000 })
        return null
      }
    },
  }
})
