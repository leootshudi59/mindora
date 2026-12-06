import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import type { Folder, MindMap } from '@/types'
import { useLibraryStore } from '@/store/libraryStore'
import { useUiStore } from '@/store/uiStore'
import { ConfirmDialog } from './dialogs/ConfirmDialog'
import { MoveDialog } from './dialogs/MoveDialog'
import { NameDialog } from './dialogs/NameDialog'
import { NewMapDialog } from './dialogs/NewMapDialog'

type DialogState =
  | { kind: 'newMap'; folderId: string | null }
  | { kind: 'newFolder'; parentId: string | null }
  | { kind: 'renameMap'; map: MindMap }
  | { kind: 'renameFolder'; folder: Folder }
  | { kind: 'move'; map: MindMap }
  | { kind: 'confirm'; title: string; description: ReactNode; confirmLabel: string; onConfirm: () => void }
  | null

export interface LibraryActions {
  openMap: (id: string) => void
  newMap: (folderId?: string | null) => void
  newFolder: (parentId?: string | null) => void
  renameMap: (map: MindMap) => void
  renameFolder: (folder: Folder) => void
  moveMap: (map: MindMap) => void
  duplicateMap: (map: MindMap) => void
  toggleFavorite: (map: MindMap) => void
  trashMap: (map: MindMap) => void
  restoreMap: (map: MindMap) => void
  deleteMapForever: (map: MindMap) => void
  trashFolder: (folder: Folder) => void
  restoreFolder: (folder: Folder) => void
  deleteFolderForever: (folder: Folder) => void
  emptyTrash: () => void
}

const Ctx = createContext<LibraryActions | null>(null)

export function useLibraryActions(): LibraryActions {
  const v = useContext(Ctx)
  if (!v) throw new Error('useLibraryActions must be used inside <LibraryActionsProvider>')
  return v
}

/** Owns every library dialog and exposes the actions that open them. */
export function LibraryActionsProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate()
  const lib = useLibraryStore.getState
  const toast = useUiStore((s) => s.toast)
  const [dialog, setDialog] = useState<DialogState>(null)
  const close = useCallback(() => setDialog(null), [])

  const actions = useMemo<LibraryActions>(
    () => ({
      openMap: (id) => navigate(`/map/${id}`),
      newMap: (folderId = null) => setDialog({ kind: 'newMap', folderId }),
      newFolder: (parentId = null) => setDialog({ kind: 'newFolder', parentId }),
      renameMap: (map) => setDialog({ kind: 'renameMap', map }),
      renameFolder: (folder) => setDialog({ kind: 'renameFolder', folder }),
      moveMap: (map) => setDialog({ kind: 'move', map }),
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
    }),
    [navigate, lib, toast],
  )

  return (
    <Ctx.Provider value={actions}>
      {children}
      <NewMapDialog
        open={dialog?.kind === 'newMap'}
        folderId={dialog?.kind === 'newMap' ? dialog.folderId : null}
        onClose={close}
        onSubmit={(title, folderId) => {
          void lib().createMap({ title, folderId }).then((m) => navigate(`/map/${m.id}?new=1`))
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
        open={dialog?.kind === 'move'}
        name={dialog?.kind === 'move' ? dialog.map.title : ''}
        currentFolderId={dialog?.kind === 'move' ? dialog.map.folderId : null}
        onClose={close}
        onSubmit={(folderId) => {
          if (dialog?.kind === 'move') {
            void lib().moveMap(dialog.map.id, folderId)
            toast('Moved')
          }
        }}
      />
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
