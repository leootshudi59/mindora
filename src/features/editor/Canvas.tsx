import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useEditorStore, ZOOM_MAX, ZOOM_MIN } from '@/store/editorStore'
import { useUiStore } from '@/store/uiStore'
import { topLevelIds } from '@/utils/tree'
import { computeDrop } from './engine/dnd'
import { lineageOf } from './model/family'
import { layoutFor } from './engine/layoutCache'
import { imageFiles } from '@/features/media/images'

interface Props {
  background: string
  children: ReactNode
}

const DRAG_THRESHOLD = 5
const TOUCH_DRAG_THRESHOLD = 9
const LONG_PRESS_MS = 320

interface Gesture {
  pointers: Map<number, { x: number; y: number }>
  startCam: { x: number; y: number; k: number }
  startPos: { x: number; y: number }
  pinch: null | { dist: number; cx: number; cy: number; cam: { x: number; y: number; k: number } }
  moved: boolean
  /** topic the gesture started on */
  nodeId: string | null
  mode: 'idle' | 'pan' | 'marquee' | 'drag'
  longPress: boolean
  longPressTimer: ReturnType<typeof setTimeout> | undefined
  /** dragged topics (top-most) while mode === 'drag' */
  dragIds: string[]
  raf: number
  last: { x: number; y: number; alt: boolean }
}

const fresh = (): Gesture => ({
  pointers: new Map(),
  startCam: { x: 0, y: 0, k: 1 },
  startPos: { x: 0, y: 0 },
  pinch: null,
  moved: false,
  nodeId: null,
  mode: 'idle',
  longPress: false,
  longPressTimer: undefined,
  dragIds: [],
  raf: 0,
  last: { x: 0, y: 0, alt: false },
})

interface Marquee {
  x: number
  y: number
  w: number
  h: number
}

/**
 * Infinite pan / zoom surface.
 *  - drag the background to pan, mouse wheel / pinch / ⌘⌃-wheel to zoom around the pointer,
 *    two-finger scroll on a trackpad pans;
 *  - drag a topic to move its branch (drop on a topic to re-parent, between topics to re-order);
 *  - Shift + drag the background to select several topics, double-click it to create a floating topic.
 * The "world" div is moved with a single transform, so nothing is limited to the window size.
 */
export function Canvas({ background, children }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const camera = useEditorStore((s) => s.camera)
  const animate = useEditorStore((s) => s.animateCamera)
  const pendingView = useEditorStore((s) => s.pendingView)
  const canvasW = useEditorStore((s) => s.canvas.w)
  const setCanvasSize = useEditorStore((s) => s.setCanvasSize)
  const dragging = useEditorStore((s) => !!s.drag)
  const connecting = useEditorStore((s) => !!s.connectMode)
  const [marquee, setMarquee] = useState<Marquee | null>(null)
  const [connectPointer, setConnectPointer] = useState<{ x: number; y: number } | null>(null)

  // keep the store informed about the canvas size
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(() => setCanvasSize(el.clientWidth, el.clientHeight))
    ro.observe(el)
    setCanvasSize(el.clientWidth, el.clientHeight)
    return () => ro.disconnect()
  }, [setCanvasSize])

  // first view of a map: restore the last viewport (or fit the map) once size and fonts are known
  const fonts = useRef(false)
  useEffect(() => {
    let alive = true
    const ready = document.fonts?.ready ?? Promise.resolve()
    void ready.then(() => {
      if (!alive) return
      fonts.current = true
      useEditorStore.getState().applyPendingView()
    })
    return () => {
      alive = false
    }
  }, [])
  useEffect(() => {
    if (pendingView && canvasW > 0 && fonts.current) useEditorStore.getState().applyPendingView()
  }, [pendingView, canvasW])

  // wheel: mouse wheel / pinch / ctrl-wheel zoom around the pointer, trackpad scroll pans
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const { camera: c, setCamera } = useEditorStore.getState()
      const rect = el.getBoundingClientRect()
      const lines = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? 400 : 1
      const dy = e.deltaY * lines
      const dx = e.deltaX * lines
      const mouseWheel = e.deltaMode !== 0 || (e.deltaX === 0 && Number.isInteger(e.deltaY) && Math.abs(e.deltaY) >= 40)
      if (e.ctrlKey || e.metaKey || (mouseWheel && !e.shiftKey)) {
        const px = e.clientX - rect.left
        const py = e.clientY - rect.top
        const speed = e.ctrlKey && !mouseWheel ? 0.0105 : 0.0016
        const k = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, c.k * Math.exp(-dy * speed)))
        const wx = (px - c.x) / c.k
        const wy = (py - c.y) / c.k
        setCamera({ k, x: px - wx * k, y: py - wy * k }, false)
      } else if (e.shiftKey && mouseWheel) {
        setCamera({ ...c, x: c.x - dy }, false)
      } else {
        setCamera({ ...c, x: c.x - dx, y: c.y - dy }, false)
      }
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [])

  // image files dropped on a topic, or on the background. Listening on the window keeps the browser from
  // leaving the app to open a file that misses the canvas.
  useEffect(() => {
    let over: Element | null = null
    const mark = (el: Element | null) => {
      if (el === over) return
      over?.removeAttribute('data-file-drop')
      el?.setAttribute('data-file-drop', 'true')
      over = el
    }
    const hasFiles = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files')
    const inside = (e: DragEvent) => {
      const s = useEditorStore.getState()
      return e.target instanceof Element && !!ref.current?.contains(e.target) && !!s.map && !s.presenting
    }
    const onOver = (e: DragEvent) => {
      if (!hasFiles(e)) return
      e.preventDefault()
      const ok = inside(e)
      e.dataTransfer!.dropEffect = ok ? 'copy' : 'none'
      mark(ok ? (e.target as Element).closest('.mm-node') : null)
    }
    const onLeave = (e: DragEvent) => {
      if (!e.relatedTarget) mark(null) // left the window
    }
    const onDrop = (e: DragEvent) => {
      if (!hasFiles(e)) return
      e.preventDefault()
      mark(null)
      if (!inside(e)) return
      const files = imageFiles(e.dataTransfer)
      if (!files.length) {
        useUiStore.getState().toast('Only images can be dropped on the map')
        return
      }
      const nodeId = (e.target as Element).closest<HTMLElement>('.mm-node')?.dataset.nodeId
      const rect = ref.current!.getBoundingClientRect()
      const s = useEditorStore.getState()
      void s.addImages(files, nodeId ? { nodeId } : { position: s.screenToWorld(e.clientX - rect.left, e.clientY - rect.top) })
    }
    window.addEventListener('dragover', onOver)
    window.addEventListener('dragleave', onLeave)
    window.addEventListener('drop', onDrop)
    return () => {
      window.removeEventListener('dragover', onOver)
      window.removeEventListener('dragleave', onLeave)
      window.removeEventListener('drop', onDrop)
    }
  }, [])

  const g = useRef<Gesture>(fresh())

  const worldOf = (clientX: number, clientY: number) => {
    const rect = ref.current!.getBoundingClientRect()
    return useEditorStore.getState().screenToWorld(clientX - rect.left, clientY - rect.top)
  }

  const cancelDrag = () => {
    const s = g.current
    cancelAnimationFrame(s.raf)
    clearTimeout(s.longPressTimer)
    if (s.mode === 'drag') useEditorStore.getState().setDrag(null)
    s.mode = 'idle'
    s.dragIds = []
    setMarquee(null)
    ref.current?.removeAttribute('data-panning')
  }

  // Esc cancels a drag in progress
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && g.current.mode === 'drag') {
        e.stopPropagation()
        cancelDrag()
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])

  const updateDrag = () => {
    const s = g.current
    const st = useEditorStore.getState()
    const map = st.map
    if (!map || s.mode !== 'drag') return
    const k = st.camera.k
    const dx = (s.last.x - s.startPos.x) / k
    const dy = (s.last.y - s.startPos.y) / k
    const layout = layoutFor(map)
    const free = map.layout === 'manual' || s.last.alt || s.dragIds.every((id) => map.nodes[id]?.parentId === null)
    const drop = computeDrop({
      layout,
      nodes: map.nodes,
      rootId: map.rootId,
      dragged: s.dragIds,
      point: worldOf(s.last.x, s.last.y),
      mapLayout: map.layout,
      allowFree: free,
      reach: 110 / k,
    })
    st.setDrag({ ids: s.dragIds, dx, dy, drop })
  }

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return
    const s = g.current
    s.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const st = useEditorStore.getState()
    if (s.pointers.size === 1) {
      s.startCam = st.camera
      s.startPos = { x: e.clientX, y: e.clientY }
      s.last = { x: e.clientX, y: e.clientY, alt: e.altKey }
      s.moved = false
      s.mode = 'idle'
      s.longPress = false
      const target = e.target as HTMLElement
      const nodeEl = target.closest<HTMLElement>('.mm-node')
      const onControl = !!target.closest('textarea, input, button, a')
      s.nodeId = nodeEl && !onControl && !st.editing && !st.presenting ? (nodeEl.dataset.nodeId ?? null) : null
      if (s.nodeId && e.pointerType === 'touch') {
        clearTimeout(s.longPressTimer)
        s.longPressTimer = setTimeout(() => {
          s.longPress = true
          navigator.vibrate?.(8)
        }, LONG_PRESS_MS)
      }
      if (!nodeEl && e.shiftKey && e.pointerType === 'mouse' && !st.presenting) s.mode = 'marquee'
    } else if (s.pointers.size === 2) {
      cancelDrag()
      const [a, b] = [...s.pointers.values()]
      s.pinch = { dist: Math.hypot(a!.x - b!.x, a!.y - b!.y), cx: (a!.x + b!.x) / 2, cy: (a!.y + b!.y) / 2, cam: st.camera }
      s.moved = true
    }
  }

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const s = g.current
    const store = useEditorStore.getState()
    if (store.connectMode && !s.pointers.size) {
      const rect = ref.current!.getBoundingClientRect()
      setConnectPointer({ x: e.clientX - rect.left, y: e.clientY - rect.top })
    }
    if (!s.pointers.has(e.pointerId)) return
    s.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    s.last = { x: e.clientX, y: e.clientY, alt: e.altKey }
    const rect = ref.current!.getBoundingClientRect()

    if (s.pointers.size >= 2 && s.pinch) {
      const [a, b] = [...s.pointers.values()]
      const dist = Math.hypot(a!.x - b!.x, a!.y - b!.y)
      const cx = (a!.x + b!.x) / 2
      const cy = (a!.y + b!.y) / 2
      const k = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, s.pinch.cam.k * (dist / s.pinch.dist)))
      const px = s.pinch.cx - rect.left
      const py = s.pinch.cy - rect.top
      const wx = (px - s.pinch.cam.x) / s.pinch.cam.k
      const wy = (py - s.pinch.cam.y) / s.pinch.cam.k
      store.setCamera({ k, x: cx - rect.left - wx * k, y: cy - rect.top - wy * k }, false)
      return
    }

    const dx = e.clientX - s.startPos.x
    const dy = e.clientY - s.startPos.y
    const threshold = e.pointerType === 'touch' ? TOUCH_DRAG_THRESHOLD : DRAG_THRESHOLD
    if (!s.moved && Math.hypot(dx, dy) < threshold) return

    if (!s.moved) {
      s.moved = true
      const map = store.map
      const canDragNode = !!s.nodeId && !!map && lineageOf(map.nodes, s.nodeId) !== map.rootId && map.nodes[lineageOf(map.nodes, s.nodeId)]?.relation !== 'parent' && (e.pointerType !== 'touch' || s.longPress)
      if (s.mode === 'marquee') {
        ref.current?.setPointerCapture(e.pointerId)
      } else if (canDragNode && map) {
        const sel = store.selectedIds.includes(s.nodeId!) ? store.selectedIds : [s.nodeId!]
        if (!store.selectedIds.includes(s.nodeId!)) store.select(s.nodeId!)
        // a couple moves as one
        s.dragIds = topLevelIds(map.nodes, sel.map((id) => lineageOf(map.nodes, id)).filter((id) => id !== map.rootId && map.nodes[id]?.relation !== 'parent'))
        s.mode = 'drag'
        ref.current?.setPointerCapture(e.pointerId)
        ref.current?.setAttribute('data-panning', 'true')
      } else {
        clearTimeout(s.longPressTimer)
        s.mode = 'pan'
        ref.current?.setPointerCapture(e.pointerId)
        ref.current?.setAttribute('data-panning', 'true')
      }
    }

    if (s.mode === 'drag') {
      if (!s.raf) {
        s.raf = requestAnimationFrame(() => {
          s.raf = 0
          updateDrag()
        })
      }
    } else if (s.mode === 'marquee') {
      const x0 = Math.min(s.startPos.x, e.clientX) - rect.left
      const y0 = Math.min(s.startPos.y, e.clientY) - rect.top
      const m = { x: x0, y: y0, w: Math.abs(dx), h: Math.abs(dy) }
      setMarquee(m)
      const map = store.map
      if (map) {
        const a = store.screenToWorld(m.x, m.y)
        const b = store.screenToWorld(m.x + m.w, m.y + m.h)
        const layout = layoutFor(map)
        const ids = layout.order.filter((id) => {
          const it = layout.items[id]!
          return it.x < b.x && it.x + it.w > a.x && it.y < b.y && it.y + it.h > a.y
        })
        store.selectMany(ids, ids[ids.length - 1] ?? null)
      }
    } else if (s.mode === 'pan') {
      store.setCamera({ ...s.startCam, x: s.startCam.x + dx, y: s.startCam.y + dy }, false)
    }
  }

  const end = (e: React.PointerEvent<HTMLDivElement>) => {
    const s = g.current
    s.pointers.delete(e.pointerId)
    if (s.pointers.size < 2) s.pinch = null
    if (s.pointers.size === 0) {
      clearTimeout(s.longPressTimer)
      const store = useEditorStore.getState()
      if (s.mode === 'drag' && e.type === 'pointerup') {
        cancelAnimationFrame(s.raf)
        s.raf = 0
        updateDrag()
        const d = useEditorStore.getState().drag
        store.setDrag(null)
        if (d?.drop?.kind === 'child') store.dropNodes(d.ids, d.drop)
        else if (d?.drop?.kind === 'free') store.moveFree(d.ids, d.dx, d.dy)
      } else if (s.mode === 'drag') {
        store.setDrag(null)
      }
      ref.current?.removeAttribute('data-panning')
      setMarquee(null)
      // a plain tap on the background clears the selection / leaves connect mode
      if (!s.moved && !s.nodeId && e.type === 'pointerup' && !(e.target as HTMLElement).closest('.mm-node')) {
        if (store.connectMode) store.cancelConnect()
        store.commitEdit()
        store.select(null)
        store.selectConnection(null)
        store.selectBoundary(null)
      }
      s.mode = 'idle'
      s.nodeId = null
    } else if (s.pointers.size === 1) {
      // continue panning with the finger that stays down
      const [p] = [...s.pointers.values()]
      s.startCam = useEditorStore.getState().camera
      s.startPos = { x: p!.x, y: p!.y }
      s.mode = 'pan'
    }
  }

  const onDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const t = e.target as HTMLElement
    if (t.closest('.mm-node, button, input, textarea, [data-canvas-hit]')) return
    const st = useEditorStore.getState()
    if (st.presenting) return
    const w = worldOf(e.clientX, e.clientY)
    st.addFloating({ x: w.x - 40, y: w.y - 18 })
  }

  // connect mode: live preview line from the source topic to the pointer
  const connectFrom = useEditorStore((s) => s.connectMode?.fromId)
  const mapNow = useEditorStore((s) => (s.connectMode ? s.map : null))
  const sourceRect = (() => {
    const it = connectFrom && mapNow ? layoutFor(mapNow).items[connectFrom] : undefined
    return it ? { cx: camera.x + (it.x + it.w / 2) * camera.k, cy: camera.y + (it.y + it.h / 2) * camera.k } : null
  })()

  return (
    <div
      ref={ref}
      className="mm-canvas"
      style={{ background }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={end}
      onPointerCancel={end}
      onDoubleClick={onDoubleClick}
      data-testid="canvas"
      data-dragging={dragging ? 'true' : undefined}
      data-connecting={connecting ? 'true' : undefined}
    >
      <div className="mm-world" data-animate={animate ? 'true' : undefined} style={{ transform: `translate3d(${camera.x}px, ${camera.y}px, 0) scale(${camera.k})` }}>
        {children}
      </div>
      {marquee && <div className="mm-marquee" style={{ left: marquee.x, top: marquee.y, width: marquee.w, height: marquee.h }} />}
      {connectFrom && sourceRect && connectPointer && (
        <svg className="mm-connect-preview" aria-hidden="true">
          <line x1={sourceRect.cx} y1={sourceRect.cy} x2={connectPointer.x} y2={connectPointer.y} />
          <circle cx={connectPointer.x} cy={connectPointer.y} r="4" />
        </svg>
      )}
    </div>
  )
}
