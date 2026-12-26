import { memo, useMemo } from 'react'
import type { MindMap } from '@/types'
import { CoupleKnot } from '@/features/editor/CoupleKnot'
import { computeLayout, contentBoxes } from '@/features/editor/engine/layout'
import { computeEdges } from '@/features/editor/engine/paths'
import { useFontsEpoch } from '@/hooks/useFontsEpoch'
import { getTheme } from '@/features/editor/engine/themes'
import { imageOf } from '@/features/editor/model/media'
import { useImageUrl } from '@/features/media/images'

function Picture({ assetId, x, y, w, h }: { assetId: string; x: number; y: number; w: number; h: number }) {
  const url = useImageUrl(assetId, true)
  // a neutral block until the picture is there
  return url ? <image href={url} x={x} y={y} width={w} height={h} preserveAspectRatio="xMidYMid slice" /> : <rect x={x} y={y} width={w} height={h} rx={6} fill="#8686a7" opacity={0.3} />
}

interface Props {
  map: Pick<MindMap, 'nodes' | 'rootId' | 'layout' | 'themeId'>
  className?: string
}

/** Static SVG thumbnail of a map, rendered from the same layout engine as the editor. */
export const MapPreview = memo(function MapPreview({ map, className }: Props) {
  const epoch = useFontsEpoch()
  const theme = getTheme(map.themeId)
  const data = useMemo(() => {
    const layout = computeLayout({ nodes: map.nodes, rootId: map.rootId, layout: map.layout, themeId: map.themeId })
    return { layout, edges: computeEdges(layout) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map.nodes, map.rootId, map.layout, map.themeId, epoch])

  const { layout, edges } = data
  const b = layout.bounds
  const pad = 36
  // A near-empty map must not be blown up to fill the thumbnail: keep a minimum world size
  // so a lone central topic stays at a believable scale.
  const MIN_W = 560
  const MIN_H = 350
  const w = Math.max(b.maxX - b.minX + pad * 2, MIN_W)
  const h = Math.max(b.maxY - b.minY + pad * 2, MIN_H)
  const vx = (b.minX + b.maxX) / 2 - w / 2
  const vy = (b.minY + b.maxY) / 2 - h / 2
  const vb = `${vx} ${vy} ${w} ${h}`
  const barColor = theme.dark ? '#e9e9f6' : '#1f1e30'

  return (
    <svg viewBox={vb} preserveAspectRatio="xMidYMid meet" className={className} aria-hidden="true" style={{ background: theme.canvas }}>
      {edges.map((e) =>
        e.filled ? <path key={e.id} d={e.d} fill={e.color} /> : <path key={e.id} d={e.d} fill="none" stroke={e.color} strokeWidth={e.strokeWidth} strokeLinecap="round" />,
      )}
      {edges.map((e) => e.knot && <CoupleKnot key={e.id} knot={e.knot} />)}
      {layout.order.map((id) => {
        const it = layout.items[id]!
        const s = it.style
        const box = contentBoxes(it)
        const image = imageOf(map.nodes[id])
        const picture = box.image && image && <Picture assetId={image.assetId} {...box.image} />
        const { row } = box
        if (it.details) {
          return (
            <g key={id}>
              <rect x={it.x} y={it.y} width={it.w} height={it.h} rx={Math.min(s.radius, it.h / 2)} fill={s.fill ?? 'transparent'} stroke={s.border ?? undefined} strokeWidth={s.border ? s.borderWidth : 0} />
              {picture}
              <text x={it.x + it.w / 2} y={row.y + row.h / 2} textAnchor="middle" dominantBaseline="central" fontSize={s.fontSize} fontWeight={s.fontWeight} fill={s.color} fontFamily="var(--mm-font)">
                {it.lines[0]}
              </text>
            </g>
          )
        }
        if (it.kind === 'sub') {
          return (
            <g key={id}>
              {s.border && <rect x={it.x} y={it.y + it.h - 2} width={it.w} height={2} rx={1} fill={s.border} />}
              {s.fill && <rect x={it.x} y={it.y} width={it.w} height={it.h} rx={s.radius} fill={s.fill} stroke={s.border ?? undefined} strokeWidth={s.border ? 1.5 : 0} />}
              {picture}
              {row.h > 0 && <rect x={row.x + s.padX} y={row.y + row.h / 2 - 3.5} width={Math.max(8, row.w - s.padX * 2)} height={7} rx={3.5} fill={s.fill ? s.color : barColor} opacity={0.32} />}
            </g>
          )
        }
        return (
          <g key={id}>
            <rect x={it.x} y={it.y} width={it.w} height={it.h} rx={Math.min(s.radius, it.h / 2)} fill={s.fill ?? 'transparent'} />
            {picture}
            <text x={it.x + it.w / 2} y={row.y + row.h / 2} textAnchor="middle" dominantBaseline="central" fontSize={s.fontSize} fontWeight={s.fontWeight} fill={s.color} fontFamily="var(--mm-font)">
              {it.lines[0]}
            </text>
          </g>
        )
      })}
    </svg>
  )
})
