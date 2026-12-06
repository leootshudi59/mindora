import { Download, History, Presentation, Redo2, Undo2 } from 'lucide-react'
import { IconButton } from '@/components/IconButton'
import { MenuLabel } from '@/components/Menu'
import { useEditorStore } from '@/store/editorStore'
import { cn } from '@/utils/cn'
import { relativeTime } from '@/utils/date'
import { MOD } from '../menus/ActionsMenu'
import { ToolMenuButton } from './ToolMenuButton'

function HistoryMenu({ onDone }: { onDone: () => void }) {
  const timeline = useEditorStore((s) => s.timeline)
  const cursor = useEditorStore((s) => s.cursor)
  const jumpTo = useEditorStore((s) => s.jumpTo)
  const items = timeline.map((e, i) => ({ e, i })).reverse()
  return (
    <div className="w-[min(320px,100vw)] p-1.5">
      <MenuLabel>History</MenuLabel>
      <div className="max-h-[320px] overflow-y-auto" role="listbox" aria-label="Map history">
        {items.map(({ e, i }) => (
          <button
            key={`${i}-${e.at}`}
            type="button"
            role="option"
            aria-selected={i === cursor}
            className={cn('mm-menu-item justify-between', i === cursor && 'bg-brand-50 text-brand', i > cursor && 'text-ink-3')}
            onClick={() => {
              jumpTo(i)
              onDone()
            }}
          >
            <span className="truncate">{e.label}</span>
            <span className="shrink-0 text-xs font-medium text-ink-3">{i === cursor ? 'Current' : relativeTime(e.at)}</span>
          </button>
        ))}
      </div>
      <p className="m-0 px-3 pt-2 pb-1 text-xs text-ink-3">Undo history is kept while this map is open.</p>
      <button
        type="button"
        className="mm-menu-item mt-1 border-t border-line"
        onClick={() => {
          useEditorStore.getState().setVersionsOpen(true)
          onDone()
        }}
      >
        <span className="flex-1">Saved versions…</span>
      </button>
    </div>
  )
}

export function UndoRedo() {
  const cursor = useEditorStore((s) => s.cursor)
  const length = useEditorStore((s) => s.timeline.length)
  const undo = useEditorStore((s) => s.undo)
  const redo = useEditorStore((s) => s.redo)
  return (
    <>
      <IconButton label="Undo" shortcut={`${MOD} Z`} disabled={cursor <= 0} onClick={undo}>
        <Undo2 size={20} />
      </IconButton>
      <IconButton label="Redo" shortcut={`${MOD} ⇧ Z`} disabled={cursor >= length - 1} onClick={redo}>
        <Redo2 size={20} />
      </IconButton>
    </>
  )
}

export function TopRightControls() {
  const setExportOpen = useEditorStore((s) => s.setExportOpen)
  const startPresentation = useEditorStore((s) => s.startPresentation)
  return (
    <div className="mm-float flex items-center gap-0.5 p-1" role="toolbar" aria-label="History and sharing">
      <UndoRedo />
      <ToolMenuButton label="History" icon={<History size={20} />} placement="bottom-end">
        {(close) => <HistoryMenu onDone={close} />}
      </ToolMenuButton>
      <span className="mx-0.5 h-5 w-px bg-line" aria-hidden="true" />
      <IconButton label="Export" onClick={() => setExportOpen(true)}>
        <Download size={20} />
      </IconButton>
      <IconButton label="Present" onClick={startPresentation}>
        <Presentation size={20} />
      </IconButton>
    </div>
  )
}

/** Phone: everything of the right bar in one compact row. */
export function PhoneToolsRight() {
  const setExportOpen = useEditorStore((s) => s.setExportOpen)
  const startPresentation = useEditorStore((s) => s.startPresentation)
  return (
    <>
      <UndoRedo />
      <ToolMenuButton label="History" icon={<History size={20} />} placement="bottom-end">
        {(close) => <HistoryMenu onDone={close} />}
      </ToolMenuButton>
      <IconButton label="Export" onClick={() => setExportOpen(true)}>
        <Download size={20} />
      </IconButton>
      <IconButton label="Present" onClick={startPresentation}>
        <Presentation size={20} />
      </IconButton>
    </>
  )
}
