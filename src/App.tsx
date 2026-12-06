import { lazy, Suspense } from 'react'
import { Route, Routes } from 'react-router-dom'
import { LibraryLayout } from '@/features/library/LibraryLayout'
import { FavoritesPage } from '@/pages/FavoritesPage'
import { HomePage } from '@/pages/HomePage'
import { MapsPage } from '@/pages/MapsPage'
import { NotFoundPage } from '@/pages/NotFoundPage'
import { RecentsPage } from '@/pages/RecentsPage'
import { TrashPage } from '@/pages/TrashPage'

// the editor is the heavy part of the app — load it on demand
const EditorPage = lazy(() => import('@/pages/EditorPage'))

export function App() {
  return (
    <Routes>
      <Route element={<LibraryLayout />}>
        <Route index element={<HomePage />} />
        <Route path="recents" element={<RecentsPage />} />
        <Route path="favorites" element={<FavoritesPage />} />
        <Route path="maps" element={<MapsPage />} />
        <Route path="maps/folder/:folderId" element={<MapsPage />} />
        <Route path="trash" element={<TrashPage />} />
      </Route>
      <Route
        path="map/:mapId"
        element={
          <Suspense fallback={<div className="h-dvh bg-canvas" />}>
            <EditorPage />
          </Suspense>
        }
      />
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  )
}
