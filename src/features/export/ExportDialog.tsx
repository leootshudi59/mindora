import { useState } from 'react'
import { FileCode2, FileImage, FileJson, FileText, Image as ImageIcon, Share2, FileType2, Workflow } from 'lucide-react'
import { Button } from '@/components/Button'
import { Dialog } from '@/components/Dialog'
import { portableAssets } from '@/services/assets'
import { useEditorStore } from '@/store/editorStore'
import { useUiStore } from '@/store/uiStore'
import { cn } from '@/utils/cn'
import { downloadBlob, downloadText, safeFilename } from '@/utils/download'
import { exportFormats, toFreemind, toJson, toMarkdown, toMermaid, toPdf, toPng, toSvg, toText, type ExportFormat } from './exporters'

const ICONS: Record<ExportFormat, React.ReactNode> = {
  png: <FileImage size={22} />,
  svg: <ImageIcon size={22} />,
  pdf: <FileType2 size={22} />,
  md: <FileCode2 size={22} />,
  mermaid: <Workflow size={22} />,
  txt: <FileText size={22} />,
  json: <FileJson size={22} />,
  freemind: <Share2 size={22} />,
}

const GRAPHIC: ExportFormat[] = ['png', 'svg', 'pdf']

/** Every format is free, unlimited and produced entirely in the browser — nothing leaves the device. */
export function ExportDialog() {
  const open = useEditorStore((s) => s.exportOpen)
  const setOpen = useEditorStore((s) => s.setExportOpen)
  const format = useUiStore((s) => s.exportFormat)
  const expandAll = useUiStore((s) => s.exportExpandAll)
  const setPrefs = useUiStore((s) => s.setExportPrefs)
  const [busy, setBusy] = useState(false)
  const toast = useUiStore((s) => s.toast)
  const hasCollapsed = useEditorStore((s) => !!s.map && Object.values(s.map.nodes).some((n) => n.collapsed))

  const run = async () => {
    const map = useEditorStore.getState().map
    if (!map) return
    const name = safeFilename(map.title)
    const opts = { expandAll }
    setBusy(true)
    try {
      if (format === 'png') downloadBlob(await toPng(map, 2, opts), `${name}.png`)
      else if (format === 'svg') downloadText((await toSvg(map, opts)).svg, `${name}.svg`, 'image/svg+xml')
      else if (format === 'pdf') downloadBlob(await toPdf(map, opts), `${name}.pdf`)
      else if (format === 'md') downloadText(toMarkdown(map), `${name}.md`, 'text/markdown')
      else if (format === 'mermaid') downloadText(toMermaid(map), `${name}.mermaid.md`, 'text/markdown')
      else if (format === 'txt') downloadText(toText(map), `${name}.txt`)
      else if (format === 'freemind') downloadText(toFreemind(map), `${name}.mm`, 'application/x-freemind')
      else downloadText(toJson(map, await portableAssets([map])), `${name}.json`, 'application/json')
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
      description="Download your mind map. Free and unlimited — nothing leaves your device."
      onSubmit={run}
      width={500}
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
              data-format={f.id}
              onClick={() => setPrefs({ format: f.id })}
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
      {GRAPHIC.includes(format) && (
        <label className={cn('mt-3 flex items-center gap-2.5 text-sm font-medium', !hasCollapsed && 'text-ink-3')}>
          <input type="checkbox" className="size-4 accent-[var(--mm-brand)]" checked={expandAll} disabled={!hasCollapsed} onChange={(e) => setPrefs({ expandAll: e.target.checked })} />
          Include collapsed branches
        </label>
      )}
    </Dialog>
  )
}
