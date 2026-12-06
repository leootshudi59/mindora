import { Navigate, useParams } from 'react-router-dom'
import { FolderPlus, Network, Plus } from 'lucide-react'
import { Button } from '@/components/Button'
import { EmptyState } from '@/components/EmptyState'
import { FolderCard } from '@/features/library/FolderCard'
import { useLibraryActions } from '@/features/library/LibraryActions'
import { GRID, MapCollection } from '@/features/library/MapCollection'
import { PageHeader } from '@/features/library/PageHeader'
import { ViewControls } from '@/features/library/ViewControls'
import { folderChain, sortFolders } from '@/features/library/utils'
import { useLibraryStore } from '@/store/libraryStore'

/** "Mind maps": the library root, or a folder when `:folderId` is present. */
export function MapsPage() {
  const { folderId = null } = useParams()
  const maps = useLibraryStore((s) => s.maps)
  const folders = useLibraryStore((s) => s.folders)
  const a = useLibraryActions()

  const current = folderId ? folders.find((f) => f.id === folderId) : null
  if (folderId && (!current || current.trashedAt)) return <Navigate to="/maps" replace />

  const subfolders = sortFolders(folders.filter((f) => (f.parentId ?? null) === folderId && !f.trashedAt))
  const here = maps.filter((m) => (m.folderId ?? null) === folderId && !m.trashedAt)
  const countIn = (id: string) => maps.filter((m) => m.folderId === id && !m.trashedAt).length + folders.filter((f) => f.parentId === id && !f.trashedAt).length
  const empty = !subfolders.length && !here.length

  return (
    <>
      <PageHeader
        title="Mind maps"
        trail={folderChain(folders, folderId)}
        actions={
          <>
            <Button variant="ghost" icon={<FolderPlus size={18} />} onClick={() => a.newFolder(folderId)}>
              <span className="hidden sm:inline">New folder</span>
              <span className="sr-only sm:hidden">New folder</span>
            </Button>
            <ViewControls />
          </>
        }
      />
      <div className="flex flex-col gap-8 px-4 pb-12 sm:px-8">
        {subfolders.length > 0 && (
          <section aria-label="Folders">
            <h2 className="m-0 mb-3 text-sm font-semibold text-ink-2">Folders</h2>
            <div className={`${GRID} sm:grid-cols-[repeat(auto-fill,minmax(232px,1fr))]`}>
              {subfolders.map((f) => (
                <FolderCard key={f.id} folder={f} count={countIn(f.id)} to={`/maps/folder/${f.id}`} />
              ))}
            </div>
          </section>
        )}
        {here.length > 0 && (
          <section aria-label="Mind maps">
            {subfolders.length > 0 && <h2 className="m-0 mb-3 text-sm font-semibold text-ink-2">Mind maps</h2>}
            <MapCollection maps={here} folders={folders} />
          </section>
        )}
        {empty && (
          <EmptyState
            icon={<Network size={36} />}
            title={current ? 'This folder is empty' : 'No mind maps yet'}
            description="Create a mind map or a folder to get started."
            action={
              <Button variant="primary" icon={<Plus size={18} />} onClick={() => a.newMap(folderId)}>
                New mind map
              </Button>
            }
          />
        )}
      </div>
    </>
  )
}
