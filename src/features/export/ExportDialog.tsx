import { useState } from 'react'
import { FileCode2, FileImage, FileJson, FileText, Image as ImageIcon } from 'lucide-react'
import { Button } from '@/components/Button'
import { Dialog } from '@/components/Dialog'
import { useEditorStore } from '@/store/editorStore'
import { useUiStore } from '@/store/uiStore'
import { cn } from '@/utils/cn'
import { downloadBlob, downloadText, safeFilename } from '@/utils/download'
import { exportFormats, toJson, toMarkdown, toPng, toSvg, toText, type ExportFormat } from './exporters'

const ICONS: Record<ExportFormat, React.ReactNode> = {
  png: <FileImage size={22} />,
  svg: <ImageIcon size={22} />,
  md: <FileCode2 size={22} />,
  txt: <FileText size={22} />,
  json: <FileJson size={22} />,
}

export function ExportDialog() {
  const open = useEditorStore((s) => s.exportOpen)
  const setOpen = useEditorStore((s) => s.setExportOpen)
  const [format, setFormat] = useState<ExportFormat>('png')
  const [busy, setBusy] = useState(false)
  const toast = useUiStore((s) => s.toast)

  const run = async () => {
    const map = useEditorStore.getState().map
    if (!map) return
    const name = safeFilename(map.title)
    setBusy(true)
    try {
      if (format === 'png') downloadBlob(await toPng(map), `${name}.png`)
      else if (format === 'svg') downloadText((await toSvg(map)).svg, `${name}.svg`, 'image/svg+xml')
      else if (format === 'md') downloadText(toMarkdown(map), `${name}.md`, 'text/markdown')
      else if (format === 'txt') downloadText(toText(map), `${name}.txt`)
      else downloadText(toJson(map), `${name}.json`, 'application/json')
      setOpen(false)
    } catch {
      toast('Export failed. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open={open}
      onClose={() => setOpen(false)}
      title="Export"
      description="Download your mind map. Nothing leaves your device."
      onSubmit={run}
      width={480}
      footer={
        <>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" disabled={busy}>
            {busy ? 'Exporting…' : 'Download'}
          </Button>
        </>
      }
    >
      <div role="radiogroup" aria-label="Format" className="flex flex-col gap-1.5">
        {exportFormats.map((f) => {
          const on = f.id === format
          return (
            <button
              key={f.id}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => setFormat(f.id)}
              className={cn('flex items-center gap-3 rounded-md border p-3 text-left transition-colors duration-[120ms]', on ? 'border-brand bg-brand-50' : 'border-line hover:bg-surface-1')}
            >
              <span className={cn('flex size-10 shrink-0 items-center justify-center rounded-md', on ? 'bg-brand-100 text-brand' : 'bg-surface-1 text-ink-2')}>{ICONS[f.id]}</span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold">
                  {f.label} <span className="font-medium text-ink-3">.{f.ext}</span>
                </span>
                <span className="block text-xs text-ink-2">{f.description}</span>
              </span>
            </button>
          )
        })}
      </div>
    </Dialog>
  )
}
