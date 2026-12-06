import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { Tooltip } from './Tooltip'

export interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  label: string
  shortcut?: string
  size?: 'sm' | 'md'
  active?: boolean
  tooltipSide?: 'top' | 'bottom' | 'left' | 'right'
  noTooltip?: boolean
  children: ReactNode
}

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { label, shortcut, size = 'md', active, tooltipSide = 'bottom', noTooltip, children, className, type = 'button', ...rest },
  ref,
) {
  const button = (
    <button ref={ref} type={type} aria-label={label} data-size={size} data-active={active ? 'true' : undefined} className={`mm-icon-btn ${className ?? ''}`} {...rest}>
      {children}
    </button>
  )
  if (noTooltip) return button
  return (
    <Tooltip label={label} shortcut={shortcut} side={tooltipSide}>
      {button}
    </Tooltip>
  )
})
