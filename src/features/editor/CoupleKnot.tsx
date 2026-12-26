import type { CSSProperties } from 'react'
import type { EdgeGeom } from './engine/paths'

/** The wedding rings of a couple, struck through when the union ended. The stroke has a halo so that it stays readable over the lines. */
export function CoupleKnot({ knot, className, style }: { knot: NonNullable<EdgeGeom['knot']>; className?: string; style?: CSSProperties }) {
  return (
    <g className={className} style={style} strokeWidth={2} strokeLinecap="round">
      {knot.rings && <path d={knot.rings} fill={knot.fill} stroke={knot.color} />}
      {knot.slash && (
        <>
          <path d={knot.slash} stroke={knot.fill} strokeWidth={6} />
          <path d={knot.slash} stroke={knot.color} />
        </>
      )}
    </g>
  )
}
