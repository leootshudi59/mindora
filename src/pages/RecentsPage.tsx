import { Clock, Plus } from 'lucide-react'
import { Button } from '@/components/Button'
import { EmptyState } from '@/components/EmptyState'
import { useLibraryActions } from '@/features/library/LibraryActions'
import { MapCollection } from '@/features/library/MapCollection'
import { PageHeader } from '@/features/library/PageHeader'
import { ViewControls } from '@/features/library/ViewControls'
import { useLibraryStore } from '@/store/libraryStore'

export function RecentsPage() {
  const maps = useLibraryStore((s) => s.maps)
  const folders = useLibraryStore((s) => s.folders)
  const a = useLibraryActions()
  const live = maps.filter((m) => !m.trashedAt)
  return (
    <>
      <PageHeader title="Recents" subtitle="Mind maps you edited lately" actions={<ViewControls showSort={false} />} />
      <div className="px-4 pb-12 sm:px-8">
        {live.length ? (
          <MapCollection maps={live} folders={folders} showLocation groupByDate />
        ) : (
          <EmptyState
            icon={<Clock size={36} />}
            title="Nothing here yet"
            description="Mind maps you create or edit will show up here."
            action={
              <Button variant="primary" icon={<Plus size={18} />} onClick={() => a.newMap()}>
                New mind map
              </Button>
            }
          />
        )}
      </div>
    </>
  )
}
