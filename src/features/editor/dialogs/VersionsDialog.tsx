import { useCallback, useEffect, useState } from 'react'
import { History, RotateCcw, Trash2 } from 'lucide-react'
import { Button } from '@/components/Button'
import { Dialog } from '@/components/Dialog'
import { IconButton } from '@/components/IconButton'
import { TextField } from '@/components/TextField'
import { revisionRepository } from '@/services/mapRepository'
import { useEditorStore } from '@/store/editorStore'
import { useUiStore } from '@/store/uiStore'
import type { MindMapRevision } from '@/types'
import { relativeTime } from '@/utils/date'

/** Persistent local versions of the map: save a named version, browse automatic ones, restore any of them. */
function Form({ mapId, onClose }: { mapId: string; onClose: () => void }) {
  const saveVersion = useEditorStore((s) => s.saveVersion)
  const restoreRevision = useEditorStore((s) => s.restoreRevision)
  const toast = useUiStore((s) => s.toast)
  const [rows, setRows] = useState<MindMapRevision[] | null>(null)
  const [label, setLabel] = useState('')

  const reload = useCallback(() => {
    void revisionRepository.list(mapId).then(setRows, () => setRows([]))
  }, [mapId])
  useEffect(reload, [reload])

  return (
    <Dialog
      open
      onClose={onClose}
      title="Version history"
      description="Versions are stored on this device. Restoring one keeps your current state as an automatic version."
      width={520}
      onSubmit={async () => {
        const rev = await saveVersion(label)
        if (rev) {
          setLabel('')
          toast('Version saved')
          reload()
        }
      }}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Close
          </Button>
          <Button variant="primary" type="submit">
            Save current version
          </Button>
        </>
      }
    >
      <TextField label="Name (optional)" value={label} placeholder="e.g. Before the workshop" onChange={(e) => setLabel(e.target.value)} />
      <div className="mt-2 max-h-[300px] overflow-y-auto rounded-md border border-line" role="list" aria-label="Saved versions">
        {rows === null && <p className="m-0 p-4 text-sm text-ink-3">Loading…</p>}
        {rows?.length === 0 && (
          <p className="m-0 flex items-center gap-2 p-4 text-sm text-ink-3">
            <History size={16} /> No version yet. Automatic versions appear after you edit and leave the map.
          </p>
        )}
        {rows?.map((r) => (
          <div key={r.id} role="listitem" className="flex items-center gap-2 border-b border-line px-3 py-2 last:border-b-0">
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-semibold">{r.label}</div>
              <div className="text-xs text-ink-3">
                {r.kind === 'manual' ? 'Saved' : 'Automatic'} · {relativeTime(r.createdAt)} · {r.nodeCount} topics
              </div>
            </div>
            <IconButton
              label="Restore this version"
              size="sm"
              onClick={async () => {
                await restoreRevision(r)
                toast('Version restored — undo brings your previous state back')
                onClose()
              }}
            >
              <RotateCcw size={16} />
            </IconButton>
            <IconButton
              label="Delete this version"
              size="sm"
              onClick={async () => {
                await revisionRepository.remove(r.id)
                reload()
              }}
            >
              <Trash2 size={16} />
            </IconButton>
          </div>
        ))}
      </div>
    </Dialog>
  )
}

export function VersionsDialog() {
  const open = useEditorStore((s) => s.versionsOpen)
  const setOpen = useEditorStore((s) => s.setVersionsOpen)
  const mapId = useEditorStore((s) => s.map?.id)
  if (!open || !mapId) return null
  return <Form key={mapId} mapId={mapId} onClose={() => setOpen(false)} />
}
