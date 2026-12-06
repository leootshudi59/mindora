import { useCallback, useState } from 'react'
import type { Anchor } from '@/components/Popover'

/** State for a popover menu anchored to an element or to a pointer position. */
export function useMenu() {
  const [anchor, setAnchor] = useState<Anchor>(null)
  const close = useCallback(() => setAnchor(null), [])
  const openFrom = useCallback((el: HTMLElement) => setAnchor((cur) => (cur === el ? null : el)), [])
  const openAt = useCallback((x: number, y: number) => setAnchor({ x, y }), [])
  return { anchor, open: anchor !== null, close, openFrom, openAt }
}
