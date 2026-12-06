import { Crosshair, Focus, List, Maximize, Minus, Network, Plus } from 'lucide-react'
import { IconButton } from '@/components/IconButton'
import { SegmentedControl } from '@/components/SegmentedControl'
import { useBreakpoint } from '@/hooks/useMediaQuery'
import { useEditorStore, ZOOM_MAX, ZOOM_MIN } from '@/store/editorStore'

export function BottomRightControls() {
  const k = useEditorStore((s) => s.camera.k)
  const viewMode = useEditorStore((s) => s.viewMode)
  const setViewMode = useEditorStore((s) => s.setViewMode)
  const focusMode = useEditorStore((s) => s.focusMode)
  const setFocusMode = useEditorStore((s) => s.setFocusMode)
  const zoomBy = useEditorStore((s) => s.zoomBy)
  const zoomTo = useEditorStore((s) => s.zoomTo)
  const fit = useEditorStore((s) => s.fit)
  const recenter = useEditorStore((s) => s.recenter)
  const hasSelection = useEditorStore((s) => !!s.selectedId)
  const bp = useBreakpoint()
  const outline = viewMode === 'outline'

  const views = (
    <div className="flex items-center gap-1">
      <SegmentedControl
        label="View"
        size="sm"
        value={viewMode}
        onChange={setViewMode}
        options={[
          { value: 'map', label: 'Map View', icon: <Network size={18} /> },
          { value: 'outline', label: 'Outline View', icon: <List size={18} /> },
        ]}
      />
      <IconButton label={focusMode ? 'Exit Focus Mode' : 'Focus Mode'} tooltipSide="top" active={focusMode} disabled={outline || (!focusMode && !hasSelection)} onClick={() => setFocusMode(!focusMode)}>
        <Focus size={20} />
      </IconButton>
    </div>
  )

  const zoom = (
    <div className="flex items-center gap-0.5">
      <IconButton label="Zoom out" tooltipSide="top" disabled={outline || k <= ZOOM_MIN + 0.001} onClick={() => zoomBy(1 / 1.2)}>
        <Minus size={20} />
      </IconButton>
      <button
        type="button"
        aria-label="Reset zoom to 100%"
        title="Reset zoom"
        disabled={outline}
        onClick={() => zoomTo(1)}
        className="h-9 min-w-[52px] rounded-md px-1 text-center text-sm font-semibold tabular-nums hover:bg-surface-1 active:bg-surface-2 disabled:text-ink-4 max-sm:hidden"
      >
        {Math.round(k * 100)}%
      </button>
      <IconButton label="Zoom in" tooltipSide="top" disabled={outline || k >= ZOOM_MAX - 0.001} onClick={() => zoomBy(1.2)}>
        <Plus size={20} />
      </IconButton>
      <IconButton label="Center on central topic" tooltipSide="top" disabled={outline} onClick={recenter} className="max-sm:hidden">
        <Crosshair size={20} />
      </IconButton>
      <IconButton label="Fit to screen" tooltipSide="top" disabled={outline} onClick={() => fit(true)}>
        <Maximize size={20} />
      </IconButton>
    </div>
  )

  return (
    <div
      className={bp === 'phone' ? 'mm-float absolute right-[var(--mm-float-gap)] bottom-[calc(var(--mm-float-gap)+env(safe-area-inset-bottom))] left-[var(--mm-float-gap)] flex items-center justify-between p-1' : 'mm-float absolute right-[var(--mm-float-gap)] bottom-[calc(var(--mm-float-gap)+env(safe-area-inset-bottom))] flex items-center gap-1 p-1'}
      style={{ zIndex: 'var(--mm-z-controls)' as unknown as number }}
      role="toolbar"
      aria-label="View"
    >
      {views}
      {bp !== 'phone' && <span className="mx-1 h-5 w-px bg-line" aria-hidden="true" />}
      {zoom}
    </div>
  )
}
