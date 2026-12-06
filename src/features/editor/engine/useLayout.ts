import { useMemo } from 'react'
import { useEditorStore } from '@/store/editorStore'
import { useFontsEpoch } from '@/hooks/useFontsEpoch'
import { layoutFor } from './layoutCache'
import type { LayoutResult } from './layout'

export function useLayout(): LayoutResult | null {
  const map = useEditorStore((s) => s.map)
  const editing = useEditorStore((s) => s.editing)
  const epoch = useFontsEpoch()
  return useMemo(
    () => (map ? layoutFor(map, editing ? { id: editing.id, text: editing.draft } : null) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [map?.nodes, map?.layout, map?.themeId, map?.rootId, editing?.id, editing?.draft, epoch],
  )
}
