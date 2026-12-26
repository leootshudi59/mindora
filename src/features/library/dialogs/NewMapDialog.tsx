import { useEffect, useMemo, useState } from 'react'
import { Button } from '@/components/Button'
import { Dialog } from '@/components/Dialog'
import { SelectField, TextField } from '@/components/TextField'
import { instantiateTemplate, templates } from '@/services/templates'
import { useLibraryStore } from '@/store/libraryStore'
import { cn } from '@/utils/cn'
import { createEmptyMap } from '@/utils/tree'
import { MapPreview } from '../MapPreview'
import { flattenFolders } from '../utils'

interface Props {
  open: boolean
  folderId: string | null
  /** pre-selected template */
  templateId?: string | null
  onSubmit: (title: string, folderId: string | null, templateId: string | null) => void
  onClose: () => void
}

export function NewMapDialog({ open, folderId, templateId = null, onSubmit, onClose }: Props) {
  const folders = useLibraryStore((s) => s.folders)
  const [title, setTitle] = useState('')
  const [target, setTarget] = useState<string>('')
  const [tpl, setTpl] = useState<string | null>(null)
  useEffect(() => {
    if (open) {
      setTitle('')
      setTarget(folderId ?? '')
      setTpl(templateId)
    }
  }, [open, folderId, templateId])

  // thumbnails of what each choice will start from
  const previews = useMemo(() => [{ id: null as string | null, name: 'Blank', map: createEmptyMap({ title: 'Blank' }) }, ...templates.map((t) => ({ id: t.id as string | null, name: t.name, map: instantiateTemplate(t) }))], [])
  const chosen = previews.find((p) => p.id === tpl)

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={tpl === 'family' ? 'New family tree' : 'New mind map'}
      description="Start from a blank map or a template — you can change everything afterwards."
      width={700}
      onSubmit={() => {
        onSubmit(title.trim() || (tpl ? chosen!.name : 'Untitled mind map'), target || null, tpl)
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
      <div role="radiogroup" aria-label="Start from" className="mb-4 grid grid-cols-6 gap-2 max-sm:grid-cols-3">
        {previews.map((p) => {
          const on = tpl === p.id
          return (
            <button
              key={p.id ?? 'blank'}
              type="button"
              role="radio"
              aria-checked={on}
              data-template={p.id ?? 'blank'}
              onClick={() => setTpl(p.id)}
              className={cn('flex flex-col overflow-hidden rounded-md border text-left transition-colors duration-[120ms]', on ? 'border-brand shadow-[0_0_0_2px_var(--mm-brand)]' : 'border-line hover:border-ink-4')}
            >
              <div className="aspect-[4/3] w-full overflow-hidden border-b border-line">
                <MapPreview map={p.map} className="size-full" />
              </div>
              <span className={cn('min-h-[2.4rem] px-2 py-1.5 text-xs leading-4 font-semibold', on ? 'text-brand' : 'text-ink')}>{p.name}</span>
            </button>
          )
        })}
      </div>
      <TextField label="Name" value={title} placeholder={chosen && tpl ? chosen.name : 'Untitled mind map'} maxLength={120} onChange={(e) => setTitle(e.target.value)} autoComplete="off" />
      <SelectField label="Location" value={target} onChange={(e) => setTarget(e.target.value)}>
        <option value="">Mind maps</option>
        {flattenFolders(folders).map(({ folder, depth }) => (
          <option key={folder.id} value={folder.id}>
            {' '.repeat(depth)}
            {folder.name}
          </option>
        ))}
      </SelectField>
    </Dialog>
  )
}
