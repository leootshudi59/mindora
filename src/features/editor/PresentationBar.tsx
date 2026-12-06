import { ChevronLeft, ChevronRight, X } from 'lucide-react'
import { Button } from '@/components/Button'
import { IconButton } from '@/components/IconButton'
import { useEditorStore } from '@/store/editorStore'
import { layoutFor } from './engine/layoutCache'

export function PresentationBar() {
  const map = useEditorStore((s) => s.map)
  const index = useEditorStore((s) => s.presentIndex)
  const step = useEditorStore((s) => s.stepPresentation)
  const stop = useEditorStore((s) => s.stopPresentation)
  if (!map) return null
  const total = layoutFor(map).order.length
  return (
    <div
      className="mm-float absolute bottom-[calc(var(--mm-float-gap)+env(safe-area-inset-bottom))] left-1/2 flex -translate-x-1/2 items-center gap-1 p-1"
      style={{ zIndex: 'var(--mm-z-controls)' as unknown as number }}
      role="toolbar"
      aria-label="Presentation"
    >
      <IconButton label="Previous topic" shortcut="←" tooltipSide="top" disabled={index <= 0} onClick={() => step(-1)}>
        <ChevronLeft size={22} />
      </IconButton>
      <span className="min-w-[64px] text-center text-sm font-semibold tabular-nums" aria-live="polite">
        {index + 1} / {total}
      </span>
      <IconButton label="Next topic" shortcut="→" tooltipSide="top" disabled={index >= total - 1} onClick={() => step(1)}>
        <ChevronRight size={22} />
      </IconButton>
      <span className="mx-1 h-5 w-px bg-line" aria-hidden="true" />
      <Button variant="ghost" size="md" icon={<X size={18} />} onClick={stop}>
        Exit
      </Button>
    </div>
  )
}
