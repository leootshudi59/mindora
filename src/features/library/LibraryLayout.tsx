import { useEffect, useState } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { SearchX } from 'lucide-react'
import { EmptyState } from '@/components/EmptyState'
import { Toaster } from '@/components/Toaster'
import { useLibraryStore } from '@/store/libraryStore'
import { useSelectionStore } from '@/store/selectionStore'
import { BulkBar } from './BulkBar'
import { LibraryActionsProvider } from './LibraryActions'
import { MapCollection } from './MapCollection'
import { PageHeader } from './PageHeader'
import { Sidebar } from './Sidebar'
import { TopBar } from './TopBar'
import { ViewControls } from './ViewControls'

/** App shell of Home / Recents / Favorites / Mind maps / Trash. */
export function LibraryLayout() {
  const load = useLibraryStore((s) => s.load)
  const loaded = useLibraryStore((s) => s.loaded)
  const maps = useLibraryStore((s) => s.maps)
  const folders = useLibraryStore((s) => s.folders)
  const [query, setQuery] = useState('')
  const [drawer, setDrawer] = useState(false)
  const { pathname } = useLocation()

  useEffect(() => {
    void load()
  }, [load])
  useEffect(() => setDrawer(false), [pathname])
  // a selection belongs to the page it was made on
  useEffect(() => useSelectionStore.getState().clear(), [pathname])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement | null)?.closest?.('input, textarea, select, [contenteditable="true"]')) return
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) return
      const st = useSelectionStore.getState()
      if (e.key === 'Escape' && st.ids.length) st.clear()
      else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'a' && st.order.length) {
        e.preventDefault()
        st.selectAll()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const q = query.trim().toLowerCase()
  const results = q ? maps.filter((m) => !m.trashedAt && m.title.toLowerCase().includes(q)) : []

  return (
    <LibraryActionsProvider>
      <div className="flex h-dvh bg-surface">
        <Sidebar />
        <Sidebar drawer open={drawer} onClose={() => setDrawer(false)} />
        <div className="flex min-w-0 flex-1 flex-col">
          <TopBar query={query} onQuery={setQuery} onMenu={() => setDrawer(true)} />
          <main className="min-h-0 flex-1 overflow-y-auto" id="main">
            {!loaded ? null : q ? (
              <>
                <PageHeader title="Search results" subtitle={`${results.length} result${results.length === 1 ? '' : 's'} for “${query.trim()}”`} actions={<ViewControls />} />
                <div className="px-4 pb-12 sm:px-8">
                  {results.length ? (
                    <MapCollection maps={results} folders={folders} showLocation />
                  ) : (
                    <EmptyState icon={<SearchX size={36} />} title="No mind maps found" description="Check the spelling or try a different word. Maps in the Trash are not searched." />
                  )}
                </div>
              </>
            ) : (
              <Outlet />
            )}
          </main>
        </div>
      </div>
      <BulkBar />
      <Toaster />
    </LibraryActionsProvider>
  )
}
