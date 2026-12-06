import { useEffect, useState } from 'react'
import { breakpoints } from '@/styles/tokens'

export function useMediaQuery(query: string): boolean {
  const get = () => (typeof window !== 'undefined' ? window.matchMedia(query).matches : false)
  const [matches, setMatches] = useState(get)
  useEffect(() => {
    const mql = window.matchMedia(query)
    const on = () => setMatches(mql.matches)
    on()
    mql.addEventListener('change', on)
    return () => mql.removeEventListener('change', on)
  }, [query])
  return matches
}

export type Breakpoint = 'phone' | 'tablet' | 'desktop'

/** phone < 640 ≤ tablet < 1024 ≤ desktop */
export function useBreakpoint(): Breakpoint {
  const phone = useMediaQuery(`(max-width: ${breakpoints.sm - 1}px)`)
  const tablet = useMediaQuery(`(max-width: ${breakpoints.lg - 1}px)`)
  return phone ? 'phone' : tablet ? 'tablet' : 'desktop'
}

/** True on touch-first devices (no hover). */
export function useCoarsePointer(): boolean {
  return useMediaQuery('(pointer: coarse)')
}
