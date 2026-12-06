import { Star } from 'lucide-react'
import { EmptyState } from '@/components/EmptyState'
import { MapCollection } from '@/features/library/MapCollection'
import { PageHeader } from '@/features/library/PageHeader'
import { ViewControls } from '@/features/library/ViewControls'
import { useLibraryStore } from '@/store/libraryStore'

export function FavoritesPage() {
  const maps = useLibraryStore((s) => s.maps)
  const folders = useLibraryStore((s) => s.folders)
  const favs = maps.filter((m) => m.favorite && !m.trashedAt)
  return (
    <>
      <PageHeader title="Favorites" subtitle="Quick access to the maps you star" actions={<ViewControls />} />
      <div className="px-4 pb-12 sm:px-8">
        {favs.length ? (
          <MapCollection maps={favs} folders={folders} showLocation />
        ) : (
          <EmptyState icon={<Star size={36} />} title="No favorites yet" description="Click the star on a mind map to keep it close at hand." />
        )}
      </div>
    </>
  )
}
