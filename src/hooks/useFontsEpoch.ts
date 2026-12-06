import { useEffect, useState } from 'react'
import { measureEpoch, resetMeasureCache } from '@/features/editor/engine/measure'

const FONTS = ['400 14px "Figtree Variable"', '600 16px "Figtree Variable"', '700 20px "Figtree Variable"']

/**
 * Text is measured with canvas to lay the map out, so measurements must be
 * redone once the web font is really available. Returns a counter that changes
 * whenever that happens (use it as a memo dependency).
 */
export function useFontsEpoch(): number {
  const [epoch, setEpoch] = useState(measureEpoch)
  useEffect(() => {
    if (!document.fonts) return
    let alive = true
    const refresh = () => {
      if (!alive) return
      resetMeasureCache()
      setEpoch(measureEpoch())
    }
    document.fonts.addEventListener('loadingdone', refresh)
    Promise.all(FONTS.map((f) => document.fonts.load(f, 'Aa'))).then(refresh, refresh)
    return () => {
      alive = false
      document.fonts.removeEventListener('loadingdone', refresh)
    }
  }, [])
  return epoch
}
