import { useEffect } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { Toaster } from '@/components/Toaster'
import { useBreakpoint } from '@/hooks/useMediaQuery'
import { Canvas } from '@/features/editor/Canvas'
import { BottomRightControls } from '@/features/editor/controls/BottomRightControls'
import { PhoneToolsLeft, TopLeftControls } from '@/features/editor/controls/TopLeftControls'
import { PhoneToolsRight, TopRightControls } from '@/features/editor/controls/TopRightControls'
import { getTheme } from '@/features/editor/engine/themes'
import { FloatingToolbar } from '@/features/editor/FloatingToolbar'
import { MapView } from '@/features/editor/MapView'
import { OutlineView } from '@/features/editor/OutlineView'
import { BoundaryToolbar, ConnectHint, ConnectionToolbar } from '@/features/editor/ObjectToolbars'
import { PersonPanel } from '@/features/editor/PersonPanel'
import { PresentationBar } from '@/features/editor/PresentationBar'
import { SaveIndicator } from '@/features/editor/controls/SaveIndicator'
import { LinkDialog } from '@/features/editor/dialogs/LinkDialog'
import { NotesDialog } from '@/features/editor/dialogs/NotesDialog'
import { VersionsDialog } from '@/features/editor/dialogs/VersionsDialog'
import { SearchBar } from '@/features/editor/SearchBar'
import { ShortcutsDialog } from '@/features/editor/ShortcutsDialog'
import { useEditorHotkeys } from '@/features/editor/useEditorHotkeys'
import { ExportDialog } from '@/features/export/ExportDialog'
import { useEditorStore } from '@/store/editorStore'
import { NotFoundPage } from './NotFoundPage'

export default function EditorPage() {
  const { mapId } = useParams()
  const [search, setSearch] = useSearchParams()
  const status = useEditorStore((s) => s.status)
  const themeId = useEditorStore((s) => s.map?.themeId)
  const title = useEditorStore((s) => s.map?.title)
  const viewMode = useEditorStore((s) => s.viewMode)
  const presenting = useEditorStore((s) => s.presenting)
  const bp = useBreakpoint()
  useEditorHotkeys()

  useEffect(() => {
    if (!mapId) return
    void useEditorStore.getState().load(mapId)
    return () => useEditorStore.getState().unload()
  }, [mapId])

  // a freshly created map opens with its central topic in edit mode
  const isNew = search.get('new')
  useEffect(() => {
    if (status !== 'ready' || !isNew) return
    const s = useEditorStore.getState()
    if (s.map) s.startEdit(s.map.rootId)
    setSearch({}, { replace: true })
  }, [status, isNew, setSearch])

  useEffect(() => {
    document.title = title ? `${title} — Mindora` : 'Mindora'
    return () => {
      document.title = 'Mindora — Cartes mentales'
    }
  }, [title])

  if (status === 'missing') return <NotFoundPage what="map" />
  const theme = getTheme(themeId ?? 'classic')

  return (
    <div className="mm-editor" data-presenting={presenting ? 'true' : undefined} style={{ ['--mm-canvas' as string]: theme.canvas }}>
      {status === 'ready' && (
        <>
          {viewMode === 'map' ? (
            <Canvas background={theme.canvas}>
              <MapView />
            </Canvas>
          ) : (
            <OutlineView />
          )}

          {!presenting && (
            <>
              <div
                className="pointer-events-none absolute inset-x-0 top-0 flex flex-col gap-2 p-[var(--mm-float-gap)] pt-[calc(var(--mm-float-gap)+env(safe-area-inset-top))] sm:flex-row sm:items-start sm:justify-between"
                style={{ zIndex: 'var(--mm-z-controls)' as unknown as number }}
              >
                <div className="pointer-events-auto min-w-0 sm:max-w-[calc(100%-240px)]">
                  <TopLeftControls compact={bp === 'phone'} />
                </div>
                {bp === 'phone' ? (
                  <div className="mm-float pointer-events-auto flex items-center justify-between p-1">
                    <div className="flex items-center gap-0.5">
                      <PhoneToolsLeft />
                    </div>
                    <div className="flex items-center gap-0.5">
                      <PhoneToolsRight />
                    </div>
                  </div>
                ) : (
                  <div className="pointer-events-auto shrink-0">
                    <TopRightControls />
                  </div>
                )}
              </div>
              <SearchBar />
              <BottomRightControls />
              {viewMode === 'map' && (
                <>
                  <FloatingToolbar />
                  <ConnectionToolbar />
                  <BoundaryToolbar />
                  <ConnectHint />
                  <PersonPanel />
                </>
              )}
              <SaveIndicator />
            </>
          )}
          {presenting && <PresentationBar />}
          <ExportDialog />
          <ShortcutsDialog />
          <NotesDialog />
          <LinkDialog />
          <VersionsDialog />
        </>
      )}
      <Toaster />
    </div>
  )
}
