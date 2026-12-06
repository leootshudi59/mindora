import type { ReactNode } from 'react'
import { Button } from '@/components/Button'
import { Dialog } from '@/components/Dialog'

interface Props {
  open: boolean
  title: string
  description: ReactNode
  confirmLabel: string
  danger?: boolean
  onConfirm: () => void
  onClose: () => void
}

export function ConfirmDialog({ open, title, description, confirmLabel, danger = true, onConfirm, onClose }: Props) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      description={description}
      onSubmit={() => {
        onConfirm()
        onClose()
      }}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant={danger ? 'danger' : 'primary'} type="submit">
            {confirmLabel}
          </Button>
        </>
      }
    />
  )
}
