import { useState } from 'react'
import { Button } from '@/components/Button'
import { Dialog } from '@/components/Dialog'
import { TextField } from '@/components/TextField'
import { useEditorStore } from '@/store/editorStore'

function Form({ id, onClose }: { id: string; onClose: () => void }) {
  const node = useEditorStore((s) => s.map?.nodes[id])
  const setLink = useEditorStore((s) => s.setLink)
  const [url, setUrl] = useState(node?.link ?? '')
  const [error, setError] = useState('')
  return (
    <Dialog
      open
      onClose={onClose}
      title="Hyperlink"
      description={node ? <>Link from “{node.text || 'Untitled topic'}”.</> : undefined}
      width={460}
      onSubmit={() => {
        if (setLink(id, url)) onClose()
        else setError('Enter a valid web address (http or https) or an email address.')
      }}
      footer={
        <>
          {node?.link && (
            <Button
              variant="ghost"
              className="mr-auto"
              onClick={() => {
                setLink(id, '')
                onClose()
              }}
            >
              Remove link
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
      <TextField
        label="Address"
        value={url}
        placeholder="https://example.com"
        inputMode="url"
        autoComplete="off"
        spellCheck={false}
        aria-invalid={!!error}
        onChange={(e) => {
          setUrl(e.target.value)
          setError('')
        }}
      />
      {error && (
        <p role="alert" className="m-0 -mt-1 text-xs font-medium text-danger">
          {error}
        </p>
      )}
    </Dialog>
  )
}

export function LinkDialog() {
  const id = useEditorStore((s) => s.linkFor)
  const setLinkFor = useEditorStore((s) => s.setLinkFor)
  const exists = useEditorStore((s) => !!(s.linkFor && s.map?.nodes[s.linkFor]))
  if (!id || !exists) return null
  return <Form key={id} id={id} onClose={() => setLinkFor(null)} />
}
