import { useEffect, useRef, type ReactNode } from 'react'
import { useEditorStore, ZOOM_MAX, ZOOM_MIN } from '@/store/editorStore'

interface Props {
  background: string
  children: ReactNode
}

const DRAG_THRESHOLD = 5

/**
 * Infinite pan/zoom surface: drag to pan, wheel / trackpad to scroll,
 * Ctrl/⌘ + wheel or pinch to zoom. The "world" div is moved with a single transform.
 */
export function Canvas({ background, children }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const camera = useEditorStore((s) => s.camera)
  const animate = useEditorStore((s) => s.animateCamera)
  const pendingFit = useEditorStore((s) => s.pendingFit)
  const viewportW = useEditorStore((s) => s.viewport.w)
  const setViewport = useEditorStore((s) => s.setViewport)

  // keep the store informed about the canvas size
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(() => setViewport(el.clientWidth, el.clientHeight))
    ro.observe(el)
    setViewport(el.clientWidth, el.clientHeight)
    return () => ro.disconnect()
  }, [setViewport])

  // initial "fit to screen" once size and fonts are known
  const fonts = useRef(false)
  useEffect(() => {
    let alive = true
    const ready = document.fonts?.ready ?? Promise.resolve()
    void ready.then(() => {
      if (!alive) return
      fonts.current = true
      if (useEditorStore.getState().pendingFit) useEditorStore.getState().fit(false)
    })
    return () => {
      alive = false
    }
  }, [])
  useEffect(() => {
    if (pendingFit && viewportW > 0 && fonts.current) useEditorStore.getState().fit(false)
  }, [pendingFit, viewportW])

  // wheel: scroll = pan, ctrl/meta (or trackpad pinch) = zoom around the pointer
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const { camera: c, setCamera } = useEditorStore.getState()
      const rect = el.getBoundingClientRect()
      if (e.ctrlKey || e.metaKey) {
        const px = e.clientX - rect.left
        const py = e.clientY - rect.top
        const k = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, c.k * Math.exp(-e.deltaY * 0.0105)))
        const wx = (px - c.x) / c.k
        const wy = (py - c.y) / c.k
        setCamera({ k, x: px - wx * k, y: py - wy * k }, false)
      } else {
        const mult = e.deltaMode === 1 ? 32 : 1
        setCamera({ ...c, x: c.x - e.deltaX * mult, y: c.y - e.deltaY * mult }, false)
      }
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [])

  // pointer gestures
  const g = useRef({
    pointers: new Map<number, { x: number; y: number }>(),
    startCam: { x: 0, y: 0, k: 1 },
    startPos: { x: 0, y: 0 },
    pinch: null as null | { dist: number; cx: number; cy: number; cam: { x: number; y: number; k: number } },
    moved: false,
    onNode: false,
    panning: false,
  })

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const s = g.current
    s.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const cam = useEditorStore.getState().camera
    if (s.pointers.size === 1) {
      s.startCam = cam
      s.startPos = { x: e.clientX, y: e.clientY }
      s.moved = false
      s.onNode = !!(e.target as HTMLElement).closest('.mm-node')
    } else if (s.pointers.size === 2) {
      const [a, b] = [...s.pointers.values()]
      s.pinch = { dist: Math.hypot(a!.x - b!.x, a!.y - b!.y), cx: (a!.x + b!.x) / 2, cy: (a!.y + b!.y) / 2, cam }
      s.moved = true
    }
  }

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const s = g.current
    if (!s.pointers.has(e.pointerId)) return
    s.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const store = useEditorStore.getState()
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
    if (!s.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return
    if (!s.moved) {
      s.moved = true
      s.panning = true
      ref.current?.setPointerCapture(e.pointerId)
      ref.current?.setAttribute('data-panning', 'true')
    }
    store.setCamera({ ...s.startCam, x: s.startCam.x + dx, y: s.startCam.y + dy }, false)
  }

  const end = (e: React.PointerEvent<HTMLDivElement>) => {
    const s = g.current
    s.pointers.delete(e.pointerId)
    if (s.pointers.size < 2) s.pinch = null
    if (s.pointers.size === 0) {
      ref.current?.removeAttribute('data-panning')
      // a plain tap on the background clears the selection
      if (!s.moved && !s.onNode && e.type === 'pointerup') {
        const st = useEditorStore.getState()
        st.commitEdit()
        st.select(null)
      }
      s.panning = false
    } else if (s.pointers.size === 1) {
      // continue panning with the finger that stays down
      const [p] = [...s.pointers.values()]
      s.startCam = useEditorStore.getState().camera
      s.startPos = { x: p!.x, y: p!.y }
    }
  }

  return (
    <div
      ref={ref}
      className="mm-canvas"
      style={{ background }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={end}
      onPointerCancel={end}
      data-testid="canvas"
    >
      <div className="mm-world" data-animate={animate ? 'true' : undefined} style={{ transform: `translate3d(${camera.x}px, ${camera.y}px, 0) scale(${camera.k})` }}>
        {children}
      </div>
    </div>
  )
}
