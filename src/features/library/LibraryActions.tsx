import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import type { MindMap, MindMapFolder } from '@/types'
import { BACKUP_FORMAT, type LibraryBackup } from '@/features/export/importers'
import { SCHEMA_VERSION } from '@/types'
import { portableAssets } from '@/services/assets'
import { useLibraryStore, folderSubtreeIds } from '@/store/libraryStore'
import { useSelectionStore } from '@/store/selectionStore'
import { useUiStore } from '@/store/uiStore'
import { downloadText } from '@/utils/download'
import { ConfirmDialog } from './dialogs/ConfirmDialog'
import { DataDialog } from './dialogs/DataDialog'
import { MoveDialog } from './dialogs/MoveDialog'
import { NameDialog } from './dialogs/NameDialog'
import { NewMapDialog } from './dialogs/NewMapDialog'

type DialogState =
  | { kind: 'newMap'; folderId: string | null; templateId: string | null }
  | { kind: 'newFolder'; parentId: string | null }
  | { kind: 'renameMap'; map: MindMap }
  | { kind: 'renameFolder'; folder: MindMapFolder }
  | { kind: 'move'; maps: MindMap[] }
  | { kind: 'moveFolder'; folder: MindMapFolder }
  | { kind: 'data' }
  | { kind: 'confirm'; title: string; description: ReactNode; confirmLabel: string; onConfirm: () => void }
  | null

export interface LibraryActions {
  openMap: (id: string) => void
  newMap: (folderId?: string | null, templateId?: string | null) => void
  /** Creates a map from a template right away and opens it. */
  newMapFromTemplate: (templateId: string, folderId?: string | null) => void
  newFolder: (parentId?: string | null) => void
  renameMap: (map: MindMap) => void
  renameFolder: (folder: MindMapFolder) => void
  moveMap: (map: MindMap) => void
  moveFolder: (folder: MindMapFolder) => void
  duplicateMap: (map: MindMap) => void
  toggleFavorite: (map: MindMap) => void
  trashMap: (map: MindMap) => void
  restoreMap: (map: MindMap) => void
  deleteMapForever: (map: MindMap) => void
  trashFolder: (folder: MindMapFolder) => void
  restoreFolder: (folder: MindMapFolder) => void
  deleteFolderForever: (folder: MindMapFolder) => void
  emptyTrash: () => void
  /** actions on the current multi-selection (`ids`) */
  bulkMove: (ids: string[]) => void
  bulkDuplicate: (ids: string[]) => void
  bulkFavorite: (ids: string[], favorite: boolean) => void
  bulkTrash: (ids: string[]) => void
  bulkRestore: (ids: string[]) => void
  bulkDelete: (ids: string[]) => void
  bulkExport: (ids: string[]) => Promise<void>
  /** backup, restore, import */
  openData: () => void
}

const Ctx = createContext<LibraryActions | null>(null)

export function useLibraryActions(): LibraryActions {
  const v = useContext(Ctx)
  if (!v) throw new Error('useLibraryActions must be used inside <LibraryActionsProvider>')
  return v
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/** Owns every library dialog and exposes the actions that open them. */
export function LibraryActionsProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate()
  const lib = useLibraryStore.getState
  const toast = useUiStore((s) => s.toast)
  const [dialog, setDialog] = useState<DialogState>(null)
  const close = useCallback(() => setDialog(null), [])

  const actions = useMemo<LibraryActions>(() => {
    const mapsOf = (ids: string[]) => lib().maps.filter((m) => ids.includes(m.id))
    const clear = () => useSelectionStore.getState().clear()
    return {
      openMap: (id) => navigate(`/map/${id}`),
      newMap: (folderId = null, templateId = null) => setDialog({ kind: 'newMap', folderId, templateId }),
      newMapFromTemplate: (templateId, folderId = null) => {
        void lib().createMap({ title: 'Untitled mind map', folderId, templateId }).then((m) => navigate(`/map/${m.id}`))
      },
      newFolder: (parentId = null) => setDialog({ kind: 'newFolder', parentId }),
      renameMap: (map) => setDialog({ kind: 'renameMap', map }),
      renameFolder: (folder) => setDialog({ kind: 'renameFolder', folder }),
      moveMap: (map) => setDialog({ kind: 'move', maps: [map] }),
      moveFolder: (folder) => setDialog({ kind: 'moveFolder', folder }),
      duplicateMap: (map) => {
        void lib().duplicateMap(map.id).then((copy) => copy && toast(`Created “${copy.title}”`))
      },
      toggleFavorite: (map) => {
        void lib().toggleFavorite(map.id)
        toast(map.favorite ? 'Removed from Favorites' : 'Added to Favorites')
      },
      trashMap: (map) => {
        void lib().trashMap(map.id)
        toast('Moved to Trash', { actionLabel: 'Undo', onAction: () => void lib().restoreMap(map.id) })
      },
      restoreMap: (map) => {
        void lib().restoreMap(map.id)
        toast('Restored')
      },
      deleteMapForever: (map) =>
        setDialog({
          kind: 'confirm',
          title: 'Delete permanently?',
          description: <>“{map.title}” will be deleted for good. This can’t be undone.</>,
          confirmLabel: 'Delete permanently',
          onConfirm: () => void lib().deleteMapForever(map.id),
        }),
      trashFolder: (folder) => {
        void lib().trashFolder(folder.id)
        toast('Folder moved to Trash', { actionLabel: 'Undo', onAction: () => void lib().restoreFolder(folder.id) })
      },
      restoreFolder: (folder) => {
        void lib().restoreFolder(folder.id)
        toast('Restored')
      },
      deleteFolderForever: (folder) =>
        setDialog({
          kind: 'confirm',
          title: 'Delete permanently?',
          description: <>The folder “{folder.name}” and every mind map inside it will be deleted for good. This can’t be undone.</>,
          confirmLabel: 'Delete permanently',
          onConfirm: () => void lib().deleteFolderForever(folder.id),
        }),
      emptyTrash: () =>
        setDialog({
          kind: 'confirm',
          title: 'Empty Trash?',
          description: 'Everything in the Trash will be deleted for good. This can’t be undone.',
          confirmLabel: 'Empty Trash',
          onConfirm: () => void lib().emptyTrash(),
        }),

      bulkMove: (ids) => setDialog({ kind: 'move', maps: mapsOf(ids) }),
      bulkDuplicate: (ids) => {
        void lib().duplicateMaps(ids).then((copies) => toast(`Created ${plural(copies.length, 'copy', 'copies')}`))
        clear()
      },
      bulkFavorite: (ids, favorite) => {
        void lib().setFavorite(ids, favorite)
        toast(favorite ? `Added ${plural(ids.length, 'mind map')} to Favorites` : `Removed ${plural(ids.length, 'mind map')} from Favorites`)
      },
      bulkTrash: (ids) => {
        void lib().trashMaps(ids)
        clear()
        toast(`Moved ${plural(ids.length, 'mind map')} to Trash`, { actionLabel: 'Undo', onAction: () => void lib().restoreMaps(ids) })
      },
      bulkRestore: (ids) => {
        void lib().restoreMaps(ids)
        clear()
        toast(`Restored ${plural(ids.length, 'mind map')}`)
      },
      bulkDelete: (ids) =>
        setDialog({
          kind: 'confirm',
          title: 'Delete permanently?',
          description: `${plural(ids.length, 'mind map')} will be deleted for good. This can’t be undone.`,
          confirmLabel: 'Delete permanently',
          onConfirm: () => {
            void lib().deleteMapsForever(ids)
            clear()
          },
        }),
      bulkExport: async (ids) => {
        const maps = mapsOf(ids)
        const used = new Set<string>()
        for (const m of maps) {
          let f = m.folderId ? lib().folders.find((x) => x.id === m.folderId) : undefined
          while (f) {
            used.add(f.id)
            f = f.parentId ? lib().folders.find((x) => x.id === f!.parentId) : undefined
          }
        }
        const backup: LibraryBackup = { app: 'mindora', format: BACKUP_FORMAT, version: SCHEMA_VERSION, exportedAt: new Date().toISOString(), maps, folders: lib().folders.filter((f) => used.has(f.id)), revisions: [], assets: await portableAssets(maps) }
        downloadText(JSON.stringify(backup, null, 2), `mindora-${maps.length}-maps.json`, 'application/json')
        toast(`Exported ${plural(maps.length, 'mind map')}`)
      },
      openData: () => setDialog({ kind: 'data' }),
    }
  }, [navigate, lib, toast])

  const moving = dialog?.kind === 'move' ? dialog.maps : null
  const movingFolders = dialog?.kind === 'moveFolder' ? new Set(folderSubtreeIds(lib().folders, dialog.folder.id)) : undefined
  const sameFolder = (maps: MindMap[]) => (maps.length && maps.every((m) => m.folderId === maps[0]!.folderId) ? maps[0]!.folderId : undefined)

  return (
    <Ctx.Provider value={actions}>
      {children}
      <NewMapDialog
        open={dialog?.kind === 'newMap'}
        folderId={dialog?.kind === 'newMap' ? dialog.folderId : null}
        templateId={dialog?.kind === 'newMap' ? dialog.templateId : null}
        onClose={close}
        onSubmit={(title, folderId, templateId) => {
          void lib().createMap({ title, folderId, templateId }).then((m) => navigate(templateId ? `/map/${m.id}` : `/map/${m.id}?new=1`))
        }}
      />
      <NameDialog
        open={dialog?.kind === 'newFolder'}
        title="New folder"
        label="Folder name"
        placeholder="New folder"
        submitLabel="Create"
        onClose={close}
        onSubmit={(name) => {
          if (dialog?.kind === 'newFolder') void lib().createFolder(name, dialog.parentId)
        }}
      />
      <NameDialog
        open={dialog?.kind === 'renameMap'}
        title="Rename mind map"
        label="Name"
        initial={dialog?.kind === 'renameMap' ? dialog.map.title : ''}
        submitLabel="Rename"
        onClose={close}
        onSubmit={(name) => {
          if (dialog?.kind === 'renameMap') void lib().renameMap(dialog.map.id, name)
        }}
      />
      <NameDialog
        open={dialog?.kind === 'renameFolder'}
        title="Rename folder"
        label="Folder name"
        initial={dialog?.kind === 'renameFolder' ? dialog.folder.name : ''}
        submitLabel="Rename"
        onClose={close}
        onSubmit={(name) => {
          if (dialog?.kind === 'renameFolder') void lib().renameFolder(dialog.folder.id, name)
        }}
      />
      <MoveDialog
        open={!!moving}
        name={moving ? (moving.length === 1 ? moving[0]!.title : plural(moving.length, 'mind map')) : ''}
        currentFolderId={moving ? sameFolder(moving) : null}
        onClose={close}
        onSubmit={(folderId) => {
          if (!moving) return
          void lib().moveMaps(moving.map((m) => m.id), folderId)
          useSelectionStore.getState().clear()
          toast('Moved')
        }}
      />
      <MoveDialog
        open={dialog?.kind === 'moveFolder'}
        name={dialog?.kind === 'moveFolder' ? dialog.folder.name : ''}
        currentFolderId={dialog?.kind === 'moveFolder' ? (dialog.folder.parentId ?? null) : null}
        excludeIds={movingFolders}
        onClose={close}
        onSubmit={(parentId) => {
          if (dialog?.kind === 'moveFolder') void lib().moveFolder(dialog.folder.id, parentId).then((ok) => toast(ok ? 'Moved' : 'A folder can’t be moved into itself'))
        }}
      />
      <DataDialog open={dialog?.kind === 'data'} onClose={close} />
      <ConfirmDialog
        open={dialog?.kind === 'confirm'}
        title={dialog?.kind === 'confirm' ? dialog.title : ''}
        description={dialog?.kind === 'confirm' ? dialog.description : ''}
        confirmLabel={dialog?.kind === 'confirm' ? dialog.confirmLabel : ''}
        onClose={close}
        onConfirm={() => dialog?.kind === 'confirm' && dialog.onConfirm()}
      />
    </Ctx.Provider>
  )
}
