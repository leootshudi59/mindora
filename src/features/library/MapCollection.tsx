import { Fragment, useEffect } from 'react'
import type { Folder, MindMap } from '@/types'
import { useSelectionStore } from '@/store/selectionStore'
import { useUiStore } from '@/store/uiStore'
import { MapCard } from './MapCard'
import { MapListHeader, MapRow } from './MapRow'
import { bucketOf, folderPath, sortMaps, type DateBucket } from './utils'

export const GRID = 'grid grid-cols-[repeat(auto-fill,minmax(160px,1fr))] gap-3 sm:grid-cols-[repeat(auto-fill,minmax(232px,1fr))] sm:gap-5'

interface Props {
  maps: MindMap[]
  folders: Folder[]
  /** show the folder a map lives in */
  showLocation?: boolean
  /** group by "Today / Yesterday …" (Recents) */
  groupByDate?: boolean
  /** keep the incoming order (otherwise the user's sort applies) */
  presorted?: boolean
}

const BUCKETS: DateBucket[] = ['Today', 'Yesterday', 'Previous 7 days', 'Earlier']

/** Grid or list of maps, following the user's view/sort preference. */
export function MapCollection({ maps, folders, showLocation, groupByDate, presorted }: Props) {
  const view = useUiStore((s) => s.libraryView)
  const sort = useUiStore((s) => s.librarySort)
  const sorted = presorted ? maps : sortMaps(maps, groupByDate ? 'modified' : sort)
  // tell the selection which maps are on screen, in order (Shift-click ranges, Select all)
  const orderKey = sorted.map((m) => m.id).join(',')
  useEffect(() => {
    useSelectionStore.getState().setOrder(orderKey ? orderKey.split(',') : [])
  }, [orderKey])

  const render = (list: MindMap[]) =>
    view === 'grid' ? (
      <div className={GRID}>
        {list.map((m) => (
          <MapCard key={m.id} map={m} location={showLocation && m.folderId ? folderPath(folders, m.folderId) : undefined} />
        ))}
      </div>
    ) : (
      <div className="overflow-hidden rounded-md bg-surface shadow-card" role="table" aria-label="Mind maps">
        <MapListHeader />
        {list.map((m) => (
          <MapRow key={m.id} map={m} location={folderPath(folders, m.folderId)} />
        ))}
      </div>
    )

  if (!groupByDate) return render(sorted)

  return (
    <div className="flex flex-col gap-8">
      {BUCKETS.map((b) => {
        const list = sorted.filter((m) => bucketOf(m.updatedAt) === b)
        if (!list.length) return <Fragment key={b} />
        return (
          <section key={b} aria-label={b}>
            <h2 className="m-0 mb-3 text-sm font-semibold text-ink-2">{b}</h2>
            {render(list)}
          </section>
        )
      })}
    </div>
  )
}
