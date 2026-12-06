import { useEffect, useState } from 'react'
import { Folder, FolderOpen, Library } from 'lucide-react'
import { Button } from '@/components/Button'
import { Dialog } from '@/components/Dialog'
import { useLibraryStore } from '@/store/libraryStore'
import { cn } from '@/utils/cn'
import { flattenFolders } from '../utils'

interface Props {
  open: boolean
  name: string
  currentFolderId: string | null
  onSubmit: (folderId: string | null) => void
  onClose: () => void
}

export function MoveDialog({ open, name, currentFolderId, onSubmit, onClose }: Props) {
  const folders = useLibraryStore((s) => s.folders)
  const [selected, setSelected] = useState<string | null>(currentFolderId)
  useEffect(() => {
    if (open) setSelected(currentFolderId)
  }, [open, currentFolderId])

  const rows = [{ id: null as string | null, name: 'Mind maps', depth: 0 }, ...flattenFolders(folders).map(({ folder, depth }) => ({ id: folder.id as string | null, name: folder.name, depth: depth + 1 }))]

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Move to…"
      description={<>Choose a destination for “{name}”.</>}
      onSubmit={() => {
        onSubmit(selected)
        onClose()
      }}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" disabled={selected === currentFolderId}>
            Move
          </Button>
        </>
      }
    >
      <div role="radiogroup" aria-label="Destination" className="max-h-72 overflow-y-auto rounded-md border border-line p-1">
        {rows.map((r) => {
          const on = selected === r.id
          return (
            <button
              key={r.id ?? 'root'}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => setSelected(r.id)}
              className={cn('flex h-9 w-full items-center gap-2.5 rounded-sm pr-3 text-left text-sm font-medium', on ? 'bg-brand-100 text-brand' : 'hover:bg-surface-1')}
              style={{ paddingLeft: 12 + r.depth * 18 }}
            >
              {r.id === null ? <Library size={18} /> : on ? <FolderOpen size={18} /> : <Folder size={18} />}
              <span className="truncate">{r.name}</span>
              {r.id === currentFolderId && <span className="ml-auto text-xs text-ink-3">Current</span>}
            </button>
          )
        })}
      </div>
    </Dialog>
  )
}
