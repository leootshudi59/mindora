import type { ReactNode } from 'react'
import { IconButton } from '@/components/IconButton'
import { Popover, type Placement } from '@/components/Popover'
import { useMenu } from '@/hooks/useMenu'

interface Props {
  label: string
  icon: ReactNode
  shortcut?: string
  placement?: Placement
  className?: string
  size?: 'sm' | 'md'
  tooltipSide?: 'top' | 'bottom' | 'left' | 'right'
  /** popover content; receives a `close` callback */
  children: (close: () => void) => ReactNode
  popoverClassName?: string
}

/** Icon button that opens a popover (bottom sheet on phones). */
export function ToolMenuButton({ label, icon, shortcut, placement = 'bottom-start', className, size = 'md', tooltipSide = 'bottom', popoverClassName, children }: Props) {
  const menu = useMenu()
  return (
    <>
      <IconButton label={label} shortcut={shortcut} size={size} tooltipSide={tooltipSide} className={className} aria-haspopup="menu" aria-expanded={menu.open} onClick={(e) => menu.openFrom(e.currentTarget)}>
        {icon}
      </IconButton>
      <Popover open={menu.open} anchor={menu.anchor} onClose={menu.close} placement={placement} sheet label={label} className={popoverClassName}>
        {children(menu.close)}
      </Popover>
    </>
  )
}
