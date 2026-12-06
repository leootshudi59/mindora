import { useEffect, useState } from 'react'
import { Button } from '@/components/Button'
import { Dialog } from '@/components/Dialog'
import { TextField } from '@/components/TextField'

interface Props {
  open: boolean
  title: string
  label: string
  initial?: string
  placeholder?: string
  submitLabel: string
  onSubmit: (name: string) => void
  onClose: () => void
}

/** Single-field dialog (rename, new folder). */
export function NameDialog({ open, title, label, initial = '', placeholder, submitLabel, onSubmit, onClose }: Props) {
  const [value, setValue] = useState(initial)
  useEffect(() => {
    if (open) setValue(initial)
  }, [open, initial])
  const submit = () => {
    if (!value.trim()) return
    onSubmit(value.trim())
    onClose()
  }
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      onSubmit={submit}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" disabled={!value.trim()}>
            {submitLabel}
          </Button>
        </>
      }
    >
      <TextField label={label} value={value} placeholder={placeholder} maxLength={120} onChange={(e) => setValue(e.target.value)} autoComplete="off" />
    </Dialog>
  )
}
