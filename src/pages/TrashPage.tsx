import { Trash2 } from 'lucide-react'
import { Button } from '@/components/Button'
import { EmptyState } from '@/components/EmptyState'
import { FolderCard } from '@/features/library/FolderCard'
import { useLibraryActions } from '@/features/library/LibraryActions'
import { GRID, MapCollection } from '@/features/library/MapCollection'
import { PageHeader } from '@/features/library/PageHeader'
import { ViewControls } from '@/features/library/ViewControls'
import { sortFolders } from '@/features/library/utils'
import { useLibraryStore } from '@/store/libraryStore'

export function TrashPage() {
  const maps = useLibraryStore((s) => s.maps)
  const folders = useLibraryStore((s) => s.folders)
  const a = useLibraryActions()

  // a map/folder deleted together with its parent folder is shown only inside that folder's entry
  const trashedIds = new Set(folders.filter((f) => f.trashedAt).map((f) => f.id))
  const topFolders = sortFolders(folders.filter((f) => f.trashedAt && !(f.parentId && trashedIds.has(f.parentId))))
  const topMaps = maps.filter((m) => m.trashedAt && !(m.folderId && trashedIds.has(m.folderId)))
  const empty = !topFolders.length && !topMaps.length

  return (
    <>
      <PageHeader
        title="Trash"
        subtitle="Items stay here until you restore them or empty the Trash."
        actions={
          <>
            <Button variant="secondary" icon={<Trash2 size={18} />} disabled={empty} onClick={a.emptyTrash}>
              Empty Trash
            </Button>
            <ViewControls />
          </>
        }
      />
      <div className="flex flex-col gap-8 px-4 pb-12 sm:px-8">
        {topFolders.length > 0 && (
          <section aria-label="Folders">
            <h2 className="m-0 mb-3 text-sm font-semibold text-ink-2">Folders</h2>
            <div className={GRID}>
              {topFolders.map((f) => (
                <FolderCard key={f.id} folder={f} count={maps.filter((m) => m.folderId === f.id).length} />
              ))}
            </div>
          </section>
        )}
        {topMaps.length > 0 && <MapCollection maps={topMaps} folders={folders} />}
        {empty && <EmptyState icon={<Trash2 size={36} />} title="The Trash is empty" description="Mind maps and folders you delete will appear here." />}
      </div>
    </>
  )
}
