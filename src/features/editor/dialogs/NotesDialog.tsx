import { useState } from 'react'
import { Button } from '@/components/Button'
import { Dialog } from '@/components/Dialog'
import { useEditorStore } from '@/store/editorStore'

function Form({ id, onClose }: { id: string; onClose: () => void }) {
  const node = useEditorStore((s) => s.map?.nodes[id])
  const setNotes = useEditorStore((s) => s.setNotes)
  const [text, setText] = useState(node?.notes ?? '')
  const hadNotes = !!node?.notes
  return (
    <Dialog
      open
      onClose={onClose}
      title="Notes"
      description={node ? <>Notes for “{node.text || 'Untitled topic'}”. They are searchable and included in exports.</> : undefined}
      width={520}
      onSubmit={() => {
        setNotes(id, text)
        onClose()
      }}
      footer={
        <>
          {hadNotes && (
            <Button
              variant="ghost"
              className="mr-auto"
              onClick={() => {
                setNotes(id, '')
                onClose()
              }}
            >
              Remove note
            </Button>
          )}
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" type="submit">
            Save
          </Button>
        </>
      }
    >
      <label htmlFor="notes-text" className="sr-only">
        Notes
      </label>
      <textarea
        id="notes-text"
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={8}
        placeholder="Write a note…"
        className="block w-full resize-y rounded-md border border-line-strong bg-surface p-3 text-sm leading-6 font-medium text-ink outline-none placeholder:text-ink-3 hover:border-ink-4 focus:border-brand focus:shadow-[0_0_0_3px_var(--mm-brand-ring)]"
      />
    </Dialog>
  )
}

export function NotesDialog() {
  const id = useEditorStore((s) => s.notesFor)
  const setNotesFor = useEditorStore((s) => s.setNotesFor)
  const exists = useEditorStore((s) => !!(s.notesFor && s.map?.nodes[s.notesFor]))
  if (!id || !exists) return null
  return <Form key={id} id={id} onClose={() => setNotesFor(null)} />
}
