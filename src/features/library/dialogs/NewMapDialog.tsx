import { useEffect, useState } from 'react'
import { Button } from '@/components/Button'
import { Dialog } from '@/components/Dialog'
import { SelectField, TextField } from '@/components/TextField'
import { useLibraryStore } from '@/store/libraryStore'
import { flattenFolders } from '../utils'

interface Props {
  open: boolean
  folderId: string | null
  onSubmit: (title: string, folderId: string | null) => void
  onClose: () => void
}

export function NewMapDialog({ open, folderId, onSubmit, onClose }: Props) {
  const folders = useLibraryStore((s) => s.folders)
  const [title, setTitle] = useState('')
  const [target, setTarget] = useState<string>('')
  useEffect(() => {
    if (open) {
      setTitle('')
      setTarget(folderId ?? '')
    }
  }, [open, folderId])

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="New mind map"
      description="Give your map a name — you can change it at any time."
      onSubmit={() => {
        onSubmit(title.trim() || 'Untitled mind map', target || null)
        onClose()
      }}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" type="submit">
            Create
          </Button>
        </>
      }
    >
      <TextField label="Name" value={title} placeholder="Untitled mind map" maxLength={120} onChange={(e) => setTitle(e.target.value)} autoComplete="off" />
      <SelectField label="Location" value={target} onChange={(e) => setTarget(e.target.value)}>
        <option value="">Mind maps</option>
        {flattenFolders(folders).map(({ folder, depth }) => (
          <option key={folder.id} value={folder.id}>
            {' '.repeat(depth)}
            {folder.name}
          </option>
        ))}
      </SelectField>
    </Dialog>
  )
}
