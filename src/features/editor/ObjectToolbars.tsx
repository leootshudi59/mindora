import { ArrowRightLeft, Palette, Spline, Trash2 } from 'lucide-react'
import { IconButton } from '@/components/IconButton'
import { MenuLabel } from '@/components/Menu'
import { useBreakpoint } from '@/hooks/useMediaQuery'
import { swatches } from '@/styles/tokens'
import { useEditorStore } from '@/store/editorStore'
import { cn } from '@/utils/cn'
import { ToolMenuButton } from './controls/ToolMenuButton'
import { computeBoundaries, computeConnection } from './engine/paths'
import { layoutFor } from './engine/layoutCache'
import { Swatch } from './menus/Swatch'
import type { ConnectionArrow, DashStyle } from '@/types'

const BAR_H = 44
const GAP = 12

function useAnchor(point: { x: number; y: number } | null, width: number) {
  const camera = useEditorStore((s) => s.camera)
  const canvas = useEditorStore((s) => s.canvas)
  const bp = useBreakpoint()
  if (!point || !canvas.w) return null
  const sx = camera.x + point.x * camera.k
  const sy = camera.y + point.y * camera.k
  const topLimit = bp === 'phone' ? 116 : 68
  if (sx < -20 || sx > canvas.w + 20 || sy < topLimit - 40 || sy > canvas.h - 40) return null
  let top = sy - BAR_H - GAP
  if (top < topLimit) top = sy + GAP + 8
  top = Math.min(Math.max(top, topLimit), canvas.h - 64 - BAR_H)
  const left = Math.min(Math.max(sx - width / 2, 8), canvas.w - width - 8)
  return { left, top }
}

const inputClass =
  'h-9 w-[132px] rounded-sm bg-surface-1 px-2.5 text-sm font-medium text-ink outline-none placeholder:text-ink-3 focus:bg-surface focus:shadow-[0_0_0_2px_var(--mm-brand)]'

function ColourGrid({ value, onPick, none }: { value: string | undefined; onPick: (c: string | undefined) => void; none?: string }) {
  return (
    <div className="w-[min(236px,100vw)] py-1.5">
      <MenuLabel>Colour</MenuLabel>
      <div className="flex flex-wrap gap-x-2 gap-y-2.5 px-3 pb-2.5">
        <Swatch color={null} label={none ?? 'Default colour'} selected={!value} onClick={() => onPick(undefined)} />
        {swatches.map((c) => (
          <Swatch key={c} color={c} label={`Colour ${c}`} selected={value === c} onClick={() => onPick(c)} />
        ))}
      </div>
    </div>
  )
}

function Segmented<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: Array<{ value: T; label: string }>; onChange: (v: T) => void }) {
  return (
    <div className="px-3 pb-2">
      <div className="pb-1 text-2xs font-semibold tracking-wide text-ink-3 uppercase">{label}</div>
      <div role="radiogroup" aria-label={label} className="flex rounded-md bg-surface-1 p-0.5">
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={value === o.value}
            onClick={() => onChange(o.value)}
            className={cn('h-8 flex-1 rounded-sm px-2 text-xs font-semibold transition-colors duration-[120ms]', value === o.value ? 'bg-surface text-brand shadow-sm' : 'text-ink-2 hover:text-ink')}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  )
}

/** Toolbar of the selected cross-connection: label, colour, width / dash / arrows, delete. */
export function ConnectionToolbar() {
  const map = useEditorStore((s) => s.map)
  const id = useEditorStore((s) => s.selectedConnectionId)
  const update = useEditorStore((s) => s.updateConnection)
  const remove = useEditorStore((s) => s.removeConnection)
  const conn = map?.connections.find((c) => c.id === id)
  const layout = map && conn ? layoutFor(map) : null
  const a = layout && conn ? layout.items[conn.fromId] : undefined
  const b = layout && conn ? layout.items[conn.toId] : undefined
  const geom = conn && a && b ? computeConnection(conn, a, b) : null
  const pos = useAnchor(geom ? geom.mid : null, 330)
  if (!conn || !geom || !pos) return null
  const style = conn.style ?? {}
  return (
    <div className="mm-toolbar" style={{ left: pos.left, top: pos.top }} role="toolbar" aria-label="Connection tools" onPointerDown={(e) => e.stopPropagation()}>
      <input
        className={inputClass}
        aria-label="Connection label"
        placeholder="Label"
        value={conn.label ?? ''}
        spellCheck={false}
        onChange={(e) => update(conn.id, { label: e.target.value }, `label:${conn.id}`)}
        onKeyDown={(e) => {
          e.stopPropagation()
          if (e.key === 'Enter' || e.key === 'Escape') (e.target as HTMLElement).blur()
        }}
      />
      <ToolMenuButton label="Connection colour" icon={<Palette size={20} />} tooltipSide="top">
        {() => <ColourGrid value={style.color} none="Default colour" onPick={(c) => update(conn.id, { style: { color: c } }, `color:${conn.id}`)} />}
      </ToolMenuButton>
      <ToolMenuButton label="Connection style" icon={<Spline size={20} />} tooltipSide="top">
        {() => (
          <div className="w-[min(260px,100vw)] py-1.5">
            <Segmented<DashStyle>
              label="Line"
              value={style.dash ?? 'solid'}
              options={[
                { value: 'solid', label: 'Solid' },
                { value: 'dashed', label: 'Dashed' },
                { value: 'dotted', label: 'Dotted' },
              ]}
              onChange={(dash) => update(conn.id, { style: { dash } })}
            />
            <Segmented<ConnectionArrow>
              label="Arrows"
              value={style.arrow ?? 'end'}
              options={[
                { value: 'none', label: 'None' },
                { value: 'end', label: 'End' },
                { value: 'both', label: 'Both' },
              ]}
              onChange={(arrow) => update(conn.id, { style: { arrow } })}
            />
            <Segmented<'1' | '2' | '4' | '6'>
              label="Thickness"
              value={String(Math.round(style.width ?? 2)) as '1' | '2' | '4' | '6'}
              options={[
                { value: '1', label: 'Thin' },
                { value: '2', label: 'Normal' },
                { value: '4', label: 'Thick' },
                { value: '6', label: 'Bold' },
              ]}
              onChange={(w) => update(conn.id, { style: { width: Number(w) } })}
            />
          </div>
        )}
      </ToolMenuButton>
      <IconButton
        label="Reverse direction"
        tooltipSide="top"
        onClick={() => update(conn.id, { fromId: conn.toId, toId: conn.fromId, bend: conn.bend ? { x: conn.bend.x, y: conn.bend.y } : undefined })}
      >
        <ArrowRightLeft size={20} />
      </IconButton>
      <div className="mm-toolbar__sep" aria-hidden="true" />
      <IconButton label="Delete connection" tooltipSide="top" onClick={() => remove(conn.id)}>
        <Trash2 size={20} />
      </IconButton>
    </div>
  )
}

/** Toolbar of the selected boundary: label, colour, delete. */
export function BoundaryToolbar() {
  const map = useEditorStore((s) => s.map)
  const id = useEditorStore((s) => s.selectedBoundaryId)
  const update = useEditorStore((s) => s.updateBoundary)
  const remove = useEditorStore((s) => s.removeBoundary)
  const b = map?.boundaries.find((x) => x.id === id)
  const geom = map && b ? computeBoundaries([b], layoutFor(map), (n) => map.nodes[n]?.children ?? [])[0] : undefined
  const pos = useAnchor(geom ? { x: geom.rect.x + geom.rect.w / 2, y: geom.rect.y } : null, 262)
  if (!b || !geom || !pos) return null
  return (
    <div className="mm-toolbar" style={{ left: pos.left, top: pos.top }} role="toolbar" aria-label="Boundary tools" onPointerDown={(e) => e.stopPropagation()}>
      <input
        className={inputClass}
        aria-label="Boundary label"
        placeholder="Label"
        value={b.label ?? ''}
        spellCheck={false}
        onChange={(e) => update(b.id, { label: e.target.value || undefined }, `label:${b.id}`)}
        onKeyDown={(e) => {
          e.stopPropagation()
          if (e.key === 'Enter' || e.key === 'Escape') (e.target as HTMLElement).blur()
        }}
      />
      <ToolMenuButton label="Boundary colour" icon={<Palette size={20} />} tooltipSide="top">
        {() => <ColourGrid value={b.color} none="Branch colour" onPick={(c) => update(b.id, { color: c }, `color:${b.id}`)} />}
      </ToolMenuButton>
      <div className="mm-toolbar__sep" aria-hidden="true" />
      <IconButton label="Delete boundary" tooltipSide="top" onClick={() => remove(b.id)}>
        <Trash2 size={20} />
      </IconButton>
    </div>
  )
}

/** Banner shown while a cross-connection is being drawn. */
export function ConnectHint() {
  const active = useEditorStore((s) => !!s.connectMode)
  const cancel = useEditorStore((s) => s.cancelConnect)
  const bp = useBreakpoint()
  if (!active) return null
  return (
    <div className="mm-float mm-hint" style={{ top: bp === 'phone' ? 124 : 76 }} role="status" data-testid="connect-hint">
      <span>Select the topic to connect to</span>
      <button type="button" className="h-8 rounded-sm px-3 text-sm font-semibold text-brand hover:bg-brand-50" onClick={cancel}>
        Cancel
      </button>
    </div>
  )
}

