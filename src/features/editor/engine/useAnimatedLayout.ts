import { useEffect, useRef, useState } from 'react'
import type { LayoutItem, LayoutResult } from './layout'

const DURATION = 240
const MAX_ANIMATED_NODES = 350
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3)

export interface AnimatedItem extends LayoutItem {
  /** 0 → 1 while a freshly revealed topic fades in */
  appear: number
}
export interface AnimatedLayout extends Omit<LayoutResult, 'items'> {
  items: Record<string, AnimatedItem>
}

const still = (l: LayoutResult): AnimatedLayout => {
  const items: Record<string, AnimatedItem> = {}
  for (const id of l.order) items[id] = { ...l.items[id]!, appear: 1 }
  return { ...l, items }
}

function interpolate(from: AnimatedLayout, target: LayoutResult, k: number): AnimatedLayout {
  const items: Record<string, AnimatedItem> = {}
  for (const id of target.order) {
    const to = target.items[id]!
    const f = from.items[id]
    if (f) {
      items[id] = { ...to, x: f.x + (to.x - f.x) * k, y: f.y + (to.y - f.y) * k, appear: 1 }
    } else {
      // new topic: grow out of its parent
      const par = to.parentId ? (items[to.parentId] ?? from.items[to.parentId] ?? target.items[to.parentId]) : undefined
      const sx = par ? par.x + par.w / 2 - to.w / 2 : to.x
      const sy = par ? par.y + par.h / 2 - to.h / 2 : to.y
      items[id] = { ...to, x: sx + (to.x - sx) * k, y: sy + (to.y - sy) * k, appear: Math.max(k, 0.01) }
    }
  }
  return { ...target, items }
}

interface Memory {
  target: LayoutResult | null
  stable: AnimatedLayout | null
  shown: AnimatedLayout | null
  from: AnimatedLayout | null
  start: number
}

/**
 * Glides topics from their previous position to the new one when the *structure*
 * changes (collapse, add, delete, layout switch). Pure text edits relayout instantly
 * so typing never lags.
 *
 * The frame is derived **during render** (not in an effect) so a newly created topic —
 * and its text box — exist in the very commit that follows the store update.
 */
export function useAnimatedLayout(target: LayoutResult | null): AnimatedLayout | null {
  const [, force] = useState(0)
  const mem = useRef<Memory>({ target: null, stable: null, shown: null, from: null, start: 0 })
  const m = mem.current

  if (target !== m.target) {
    const prev = m.target
    const reduce = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    const structural =
      !!target &&
      !!prev &&
      !!m.shown &&
      !reduce &&
      target.order.length <= MAX_ANIMATED_NODES &&
      (prev.layout !== target.layout || prev.order.length !== target.order.length || prev.order.some((id, i) => id !== target.order[i]))
    m.from = structural ? m.shown : null
    m.start = performance.now()
    m.target = target
    m.stable = target ? still(target) : null
  }

  let frame: AnimatedLayout | null = null
  if (target) {
    const t = m.from ? Math.min(1, (performance.now() - m.start) / DURATION) : 1
    frame = t < 1 && m.from ? interpolate(m.from, target, easeOut(t)) : m.stable
    if (t >= 1) m.from = null
  }
  m.shown = frame

  const animating = !!m.from
  useEffect(() => {
    if (!animating) return
    let raf = 0
    const loop = () => {
      force((n) => n + 1)
      if (performance.now() - mem.current.start < DURATION + 16) raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [animating, target])

  return frame
}
