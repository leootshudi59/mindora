import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { Network, Plus } from 'lucide-react'
import { Button } from '@/components/Button'
import { EmptyState } from '@/components/EmptyState'
import { useLibraryActions } from '@/features/library/LibraryActions'
import { MapCard } from '@/features/library/MapCard'
import { GRID } from '@/features/library/MapCollection'
import { PageHeader } from '@/features/library/PageHeader'
import { folderPath, sortMaps } from '@/features/library/utils'
import { TemplateCard } from '@/features/library/TemplateCard'
import { templates } from '@/services/templates'
import { useLibraryStore } from '@/store/libraryStore'
import { useSelectionStore } from '@/store/selectionStore'

function NewTile() {
  const a = useLibraryActions()
  return (
    <button
      type="button"
      onClick={() => a.newMap()}
      className="group flex flex-col overflow-hidden rounded-md bg-surface text-left shadow-card transition-shadow duration-[180ms] ease-mm hover:shadow-[var(--mm-shadow-card-hover)]"
    >
      <div className="flex aspect-[16/10] items-center justify-center border-b border-line bg-surface-1">
        <span className="flex size-12 items-center justify-center rounded-full bg-brand text-white transition-colors duration-[120ms] group-hover:bg-brand-hover">
          <Plus size={26} strokeWidth={2.25} />
        </span>
      </div>
      <div className="px-3.5 pt-3 pb-3.5">
        <div className="text-sm leading-5 font-semibold">Blank mind map</div>
        <div className="mt-0.5 text-xs leading-4 text-ink-3">Start from a central topic</div>
      </div>
    </button>
  )
}

export function HomePage() {
  const maps = useLibraryStore((s) => s.maps)
  const folders = useLibraryStore((s) => s.folders)
  const a = useLibraryActions()
  const live = maps.filter((m) => !m.trashedAt)
  const recent = sortMaps(live, 'modified').slice(0, 7)
  const favorites = sortMaps(live.filter((m) => m.favorite), 'modified').slice(0, 4)
  const orderKey = [...new Set([...recent, ...favorites].map((m) => m.id))].join(',')
  useEffect(() => {
    useSelectionStore.getState().setOrder(orderKey ? orderKey.split(',') : [])
  }, [orderKey])

  if (!live.length) {
    return (
      <>
        <PageHeader title="Home" />
        <EmptyState
          icon={<Network size={36} />}
          title="Create your first mind map"
          description="Capture ideas, plan projects and organise your thinking — everything stays on this device."
          action={
            <Button variant="primary" size="lg" icon={<Plus size={20} />} onClick={() => a.newMap()}>
              New mind map
            </Button>
          }
        />
      </>
    )
  }

  return (
    <>
      <PageHeader title="Home" />
      <div className="flex flex-col gap-10 px-4 pb-12 sm:px-8">
        <section aria-labelledby="home-recent">
          <div className="mb-3 flex items-baseline justify-between">
            <h2 id="home-recent" className="m-0 text-lg font-bold">
              Recent
            </h2>
            <Link to="/recents" className="text-sm font-semibold text-brand hover:underline">
              View all
            </Link>
          </div>
          <div className={GRID}>
            <NewTile />
            {recent.map((m) => (
              <MapCard key={m.id} map={m} location={m.folderId ? folderPath(folders, m.folderId) : undefined} />
            ))}
          </div>
        </section>
        {favorites.length > 0 && (
          <section aria-labelledby="home-fav">
            <div className="mb-3 flex items-baseline justify-between">
              <h2 id="home-fav" className="m-0 text-lg font-bold">
                Favorites
              </h2>
              <Link to="/favorites" className="text-sm font-semibold text-brand hover:underline">
                View all
              </Link>
            </div>
            <div className={GRID}>
              {favorites.map((m) => (
                <MapCard key={m.id} map={m} location={m.folderId ? folderPath(folders, m.folderId) : undefined} />
              ))}
            </div>
          </section>
        )}
        <section aria-labelledby="home-templates">
          <div className="mb-3 flex items-baseline justify-between">
            <h2 id="home-templates" className="m-0 text-lg font-bold">
              Templates
            </h2>
          </div>
          <div className={GRID}>
            {templates.map((t) => (
              <TemplateCard key={t.id} template={t} />
            ))}
          </div>
        </section>
      </div>
    </>
  )
}
