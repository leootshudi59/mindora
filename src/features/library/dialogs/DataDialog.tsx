import { useEffect, useRef, useState } from 'react'
import { Database, Download, FileUp, HardDrive, ShieldCheck, Upload } from 'lucide-react'
import { Button } from '@/components/Button'
import { Dialog } from '@/components/Dialog'
import { parseImportText, type ImportedMap, type LibraryBackup } from '@/features/export/importers'
import { buildBackup } from '@/services/backup'
import { requestPersistentStorage, storageEstimate } from '@/services/mapRepository'
import { useLibraryStore } from '@/store/libraryStore'
import { useUiStore } from '@/store/uiStore'
import { cn } from '@/utils/cn'
import { downloadText } from '@/utils/download'
import { nodeCount } from '@/utils/tree'

interface Props {
  open: boolean
  onClose: () => void
}

type Pending =
  | { kind: 'maps'; items: ImportedMap[]; errors: string[] }
  | { kind: 'backup'; backup: LibraryBackup; warnings: string[]; mode: 'merge' | 'replace' }
  | { kind: 'error'; errors: string[] }

const mb = (n: number) => (n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : n >= 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`)
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/** "Your data": where it lives, a complete backup, restore, and import of single maps. Everything stays local. */
export function DataDialog({ open, onClose }: Props) {
  const maps = useLibraryStore((s) => s.maps)
  const folders = useLibraryStore((s) => s.folders)
  const importMaps = useLibraryStore((s) => s.importMaps)
  const restoreBackup = useLibraryStore((s) => s.restoreBackup)
  const toast = useUiStore((s) => s.toast)
  const [pending, setPending] = useState<Pending | null>(null)
  const [usage, setUsage] = useState<{ usage: number; quota: number } | null>(null)
  const [persisted, setPersisted] = useState<boolean | null>(null)
  const [busy, setBusy] = useState(false)
  const importRef = useRef<HTMLInputElement>(null)
  const restoreRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!open) return
    setPending(null)
    void storageEstimate().then(setUsage)
    void navigator.storage?.persisted?.().then(setPersisted, () => setPersisted(null))
  }, [open])

  const readFiles = async (files: FileList | null, kind: 'import' | 'restore') => {
    if (!files?.length) return
    setBusy(true)
    try {
      if (kind === 'restore') {
        const f = files[0]!
        const out = parseImportText(await f.text(), f.name)
        if (out.kind === 'backup') setPending({ kind: 'backup', backup: out.backup, warnings: out.warnings, mode: 'merge' })
        else if (out.kind === 'maps') setPending({ kind: 'error', errors: ['This file contains a single mind map, not a library backup. Use “Import mind maps” instead.'] })
        else setPending({ kind: 'error', errors: out.errors })
        return
      }
      const items: ImportedMap[] = []
      const errors: string[] = []
      for (const f of Array.from(files)) {
        const out = parseImportText(await f.text(), f.name)
        if (out.kind === 'maps') items.push(...out.maps)
        else if (out.kind === 'backup') errors.push(`${f.name}: this is a library backup — use “Restore from a backup” instead.`)
        else errors.push(`${f.name}: ${out.errors.join(' ')}`)
      }
      setPending({ kind: 'maps', items, errors })
    } finally {
      setBusy(false)
      if (importRef.current) importRef.current.value = ''
      if (restoreRef.current) restoreRef.current.value = ''
    }
  }

  const confirm = async () => {
    if (!pending) return
    setBusy(true)
    try {
      if (pending.kind === 'maps' && pending.items.length) {
        await importMaps(pending.items.map((i) => i.map), null)
        toast(`Imported ${plural(pending.items.length, 'mind map')}`)
        onClose()
      } else if (pending.kind === 'backup') {
        const res = await restoreBackup(pending.backup, pending.mode)
        if (res) {
          toast(`Restored ${plural(res.maps, 'mind map')} and ${plural(res.folders, 'folder')}`)
          onClose()
        }
      }
    } finally {
      setBusy(false)
    }
  }

  const card = 'rounded-md border border-line p-3'
  const canConfirm = pending && ((pending.kind === 'maps' && pending.items.length > 0) || pending.kind === 'backup')

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Your data"
      description="Mindora has no account and no server: everything lives in this browser, on this device."
      width={540}
      onSubmit={() => void confirm()}
      footer={
        <>
          <Button variant="ghost" onClick={pending ? () => setPending(null) : onClose}>
            {pending ? 'Back' : 'Close'}
          </Button>
          {canConfirm && (
            <Button variant="primary" type="submit" disabled={busy}>
              {pending.kind === 'backup' ? (pending.mode === 'replace' ? 'Replace my library' : 'Restore') : `Import ${plural(pending.kind === 'maps' ? pending.items.length : 0, 'mind map')}`}
            </Button>
          )}
        </>
      }
    >
      {!pending && (
        <div className="flex flex-col gap-3">
          <section className={card} aria-label="Storage">
            <div className="flex items-start gap-3">
              <HardDrive size={20} className="mt-0.5 shrink-0 text-ink-3" />
              <div className="min-w-0 flex-1 text-sm">
                <div className="font-semibold">
                  {plural(maps.filter((m) => !m.trashedAt).length, 'mind map')} · {plural(folders.filter((f) => !f.trashedAt).length, 'folder')}
                </div>
                <div className="text-xs text-ink-2">{usage ? `${mb(usage.usage)} used of about ${mb(usage.quota)} available.` : 'Storage usage is not reported by this browser.'}</div>
                {persisted === false && (
                  <button
                    type="button"
                    className="mt-1.5 inline-flex items-center gap-1.5 rounded-sm text-xs font-semibold text-brand hover:underline"
                    onClick={async () => {
                      const ok = await requestPersistentStorage()
                      setPersisted(ok)
                      toast(ok ? 'Your data is now protected from automatic clean-up' : 'The browser declined — keep a backup to be safe')
                    }}
                  >
                    <ShieldCheck size={14} /> Protect from automatic clean-up
                  </button>
                )}
                {persisted === true && (
                  <div className="mt-1 inline-flex items-center gap-1.5 text-xs font-medium text-ink-3">
                    <ShieldCheck size={14} /> Protected from automatic clean-up
                  </div>
                )}
              </div>
            </div>
          </section>

          <section className={card} aria-label="Backup">
            <div className="flex items-center gap-3">
              <Database size={20} className="shrink-0 text-ink-3" />
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold">Back up everything</div>
                <div className="text-xs text-ink-2">One file with all maps, folders and saved versions.</div>
              </div>
              <Button
                variant="ghost"
                icon={<Download size={18} />}
                onClick={async () => {
                  try {
                    const b = await buildBackup()
                    downloadText(JSON.stringify(b, null, 2), `mindora-backup-${new Date().toISOString().slice(0, 10)}.json`, 'application/json')
                    toast(`Backed up ${plural(b.maps.length, 'mind map')}`)
                  } catch {
                    toast('Could not read the library to back it up')
                  }
                }}
              >
                Download
              </Button>
            </div>
          </section>

          <section className={card} aria-label="Restore">
            <div className="flex items-center gap-3">
              <Upload size={20} className="shrink-0 text-ink-3" />
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold">Restore from a backup</div>
                <div className="text-xs text-ink-2">The file is checked before anything is changed.</div>
              </div>
              <Button variant="ghost" onClick={() => restoreRef.current?.click()} disabled={busy}>
                Choose file…
              </Button>
              <input ref={restoreRef} type="file" accept=".json,application/json" className="sr-only" aria-label="Backup file" onChange={(e) => void readFiles(e.target.files, 'restore')} />
            </div>
          </section>

          <section className={card} aria-label="Import">
            <div className="flex items-center gap-3">
              <FileUp size={20} className="shrink-0 text-ink-3" />
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold">Import mind maps</div>
                <div className="text-xs text-ink-2">Mindora JSON or FreeMind (.mm) files. Existing maps are never overwritten.</div>
              </div>
              <Button variant="ghost" onClick={() => importRef.current?.click()} disabled={busy}>
                Choose files…
              </Button>
              <input ref={importRef} type="file" multiple accept=".json,.mm,application/json,text/xml,application/xml" className="sr-only" aria-label="Mind map files" onChange={(e) => void readFiles(e.target.files, 'import')} />
            </div>
          </section>
        </div>
      )}

      {pending?.kind === 'maps' && (
        <div className="flex flex-col gap-3" data-testid="import-preview">
          {pending.items.length > 0 && (
            <ul className="m-0 flex max-h-60 list-none flex-col gap-1.5 overflow-y-auto p-0">
              {pending.items.map((i) => (
                <li key={i.map.id} className={card}>
                  <div className="truncate text-sm font-semibold">{i.map.title}</div>
                  <div className="text-xs text-ink-2">
                    {plural(nodeCount(i.map.nodes), 'topic')} · from {i.source}
                  </div>
                  {i.warnings.length > 0 && <div className="mt-1 text-xs font-medium text-ink-3">Repaired while importing: {i.warnings.join(' ')}</div>}
                </li>
              ))}
            </ul>
          )}
          {pending.errors.length > 0 && (
            <div role="alert" className="rounded-md bg-danger-50 p-3 text-xs font-medium text-danger">
              {pending.errors.map((e) => (
                <div key={e}>{e}</div>
              ))}
            </div>
          )}
          {!pending.items.length && !pending.errors.length && <p className="m-0 text-sm text-ink-2">Nothing to import.</p>}
        </div>
      )}

      {pending?.kind === 'backup' && (
        <div className="flex flex-col gap-3" data-testid="restore-preview">
          <div className={card}>
            <div className="text-sm font-semibold">Valid backup</div>
            <div className="text-xs text-ink-2">
              {plural(pending.backup.maps.length, 'mind map')} · {plural(pending.backup.folders.length, 'folder')} · {plural(pending.backup.revisions.length, 'saved version')}
              {pending.backup.exportedAt ? ` · made ${new Date(pending.backup.exportedAt).toLocaleDateString()}` : ''}
            </div>
            {pending.warnings.length > 0 && <div className="mt-1 text-xs font-medium text-ink-3">{pending.warnings.slice(0, 3).join(' ')}</div>}
          </div>
          <div role="radiogroup" aria-label="How to restore" className="flex flex-col gap-1.5">
            {(
              [
                ['merge', 'Add to my library', 'Keeps everything you have; items that already exist are added as copies.'],
                ['replace', 'Replace my library', 'Your current maps, folders and versions are replaced by the backup.'],
              ] as const
            ).map(([mode, label, hint]) => (
              <button
                key={mode}
                type="button"
                role="radio"
                aria-checked={pending.mode === mode}
                onClick={() => setPending({ ...pending, mode })}
                className={cn('rounded-md border p-3 text-left transition-colors duration-[120ms]', pending.mode === mode ? 'border-brand bg-brand-50' : 'border-line hover:bg-surface-1')}
              >
                <div className="text-sm font-semibold">{label}</div>
                <div className="text-xs text-ink-2">{hint}</div>
              </button>
            ))}
          </div>
        </div>
      )}

      {pending?.kind === 'error' && (
        <div role="alert" className="rounded-md bg-danger-50 p-3 text-sm font-medium text-danger" data-testid="import-error">
          {pending.errors.map((e) => (
            <div key={e}>{e}</div>
          ))}
        </div>
      )}
    </Dialog>
  )
}
