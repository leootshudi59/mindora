import type { MindMap } from '@/types'
import { computeLayout, type LayoutResult } from './layout'
import { measureEpoch } from './measure'

type Source = Pick<MindMap, 'nodes' | 'rootId' | 'layout' | 'themeId'>

let last: {
  nodes: Source['nodes']
  rootId: string
  layout: string
  themeId: string
  ovId: string | null
  ovText: string | null
  epoch: number
  result: LayoutResult
} | null = null

/** Single-entry memo shared by the renderer and the store's camera commands. */
export function layoutFor(map: Source, override?: { id: string; text: string } | null): LayoutResult {
  const epoch = measureEpoch()
  const ovId = override?.id ?? null
  const ovText = override?.text ?? null
  if (
    last &&
    last.nodes === map.nodes &&
    last.rootId === map.rootId &&
    last.layout === map.layout &&
    last.themeId === map.themeId &&
    last.ovId === ovId &&
    last.ovText === ovText &&
    last.epoch === epoch
  ) {
    return last.result
  }
  const result = computeLayout({ nodes: map.nodes, rootId: map.rootId, layout: map.layout, themeId: map.themeId, override })
  last = { nodes: map.nodes, rootId: map.rootId, layout: map.layout, themeId: map.themeId, ovId, ovText, epoch, result }
  return result
}
