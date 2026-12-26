import { Bold, Italic, Minus, Plus, RotateCcw } from 'lucide-react'
import type { DashStyle, LineShape, NodeShape } from '@/types'
import { Button } from '@/components/Button'
import { MenuLabel } from '@/components/Menu'
import { swatches } from '@/styles/tokens'
import { useEditorStore } from '@/store/editorStore'
import { cn } from '@/utils/cn'
import { layoutFor } from '../engine/layoutCache'
import { Swatch } from './Swatch'

const SHAPES: Array<{ value: NodeShape; label: string; icon: React.ReactNode }> = [
  { value: 'rounded', label: 'Rounded', icon: <rect x="3" y="6" width="22" height="14" rx="5" /> },
  { value: 'pill', label: 'Pill', icon: <rect x="3" y="6" width="22" height="14" rx="7" /> },
  { value: 'rectangle', label: 'Rectangle', icon: <rect x="3" y="6" width="22" height="14" rx="1" /> },
  { value: 'line', label: 'Underline', icon: <path d="M3 21h22" strokeWidth="2.4" strokeLinecap="round" fill="none" /> },
  { value: 'none', label: 'No shape', icon: <rect x="3" y="6" width="22" height="14" rx="3" fill="none" strokeDasharray="3 3" /> },
]

const row = 'flex flex-wrap items-center gap-x-2 gap-y-2.5 px-3 pb-2'

const LINE_SHAPES: Array<{ value: LineShape; label: string; icon: React.ReactNode }> = [
  { value: 'curve', label: 'Curved', icon: <path d="M3 20C12 20 14 6 25 6" fill="none" strokeWidth="2.2" strokeLinecap="round" /> },
  { value: 'straight', label: 'Straight', icon: <path d="M3 20 25 6" fill="none" strokeWidth="2.2" strokeLinecap="round" /> },
  { value: 'elbow', label: 'Elbow', icon: <path d="M3 20h8a3 3 0 0 0 3-3V9a3 3 0 0 1 3-3h8" fill="none" strokeWidth="2.2" strokeLinecap="round" /> },
]
const DASHES: Array<{ value: DashStyle; label: string; icon: React.ReactNode }> = [
  { value: 'solid', label: 'Solid', icon: <path d="M3 13h22" fill="none" strokeWidth="2.4" strokeLinecap="round" /> },
  { value: 'dashed', label: 'Dashed', icon: <path d="M3 13h5M11.5 13h5M20 13h5" fill="none" strokeWidth="2.4" strokeLinecap="round" /> },
  { value: 'dotted', label: 'Dotted', icon: <path d="M4 13h.01M10 13h.01M16 13h.01M22 13h.01" fill="none" strokeWidth="3.4" strokeLinecap="round" /> },
]
const LINE_WIDTHS = [1, 2, 3, 4, 6, 8]

function IconRadios<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: Array<{ value: T; label: string; icon: React.ReactNode }>; onChange: (v: T) => void }) {
  return (
    <div className="flex gap-1 px-3 pb-2" role="radiogroup" aria-label={label}>
      {options.map((o) => {
        const on = value === o.value
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={o.label}
            title={o.label}
            onClick={() => onChange(o.value)}
            className={cn('flex h-9 w-full items-center justify-center rounded-sm transition-colors duration-[120ms]', on ? 'bg-brand-100 text-brand' : 'text-ink-2 hover:bg-surface-1')}
          >
            <svg viewBox="0 0 28 26" width="28" height="26" stroke="currentColor" aria-hidden="true">
              {o.icon}
            </svg>
          </button>
        )
      })}
    </div>
  )
}

export function StyleMenu() {
  const map = useEditorStore((s) => s.map)
  const selectedId = useEditorStore((s) => s.selectedId)
  const updateStyle = useEditorStore((s) => s.updateStyle)
  const setBranchColor = useEditorStore((s) => s.setBranchColor)
  const resetStyle = useEditorStore((s) => s.resetStyle)
  const count = useEditorStore((s) => s.selectedIds.length)
  if (!map || !selectedId) return null
  const item = layoutFor(map).items[selectedId]
  const node = map.nodes[selectedId]
  if (!item || !node) return null
  const st = item.style
  const own = node.style ?? {}
  const palette = layoutFor(map).theme.palette

  return (
    <div className="w-[min(304px,100vw)] py-1.5">
      {count > 1 && <p className="m-0 px-3 pt-1 pb-0.5 text-xs font-medium text-ink-3">Applies to {count} selected topics</p>}
      <MenuLabel>Shape</MenuLabel>
      <div className="flex gap-1 px-3 pb-2" role="radiogroup" aria-label="Shape">
        {SHAPES.map((s) => {
          const on = st.shape === s.value
          return (
            <button
              key={s.value}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={s.label}
              title={s.label}
              onClick={() => updateStyle({ shape: s.value })}
              className={cn('flex h-9 w-full items-center justify-center rounded-sm transition-colors duration-[120ms]', on ? 'bg-brand-100 text-brand' : 'text-ink-2 hover:bg-surface-1')}
            >
              <svg viewBox="0 0 28 26" width="28" height="26" fill="currentColor" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                {s.icon}
              </svg>
            </button>
          )
        })}
      </div>

      <MenuLabel>Fill</MenuLabel>
      <div className={row}>
        <Swatch color={null} label="Default fill" selected={!own.fill} onClick={() => updateStyle({ fill: undefined })} />
        {swatches.map((c) => (
          <Swatch key={c} color={c} label={`Fill ${c}`} selected={own.fill === c} onClick={() => updateStyle({ fill: c })} />
        ))}
      </div>

      <MenuLabel>Text colour</MenuLabel>
      <div className={row}>
        <Swatch color={null} label="Automatic text colour" selected={!own.color} onClick={() => updateStyle({ color: undefined })} />
        {swatches.map((c) => (
          <Swatch key={c} color={c} label={`Text ${c}`} selected={own.color === c} onClick={() => updateStyle({ color: c })} />
        ))}
      </div>

      <MenuLabel>Border / line</MenuLabel>
      <div className={row}>
        <Swatch color={null} label="Default border" selected={!own.border} onClick={() => updateStyle({ border: undefined })} />
        {swatches.map((c) => (
          <Swatch key={c} color={c} label={`Border ${c}`} selected={own.border === c} onClick={() => updateStyle({ border: c })} />
        ))}
      </div>

      <MenuLabel>Border width</MenuLabel>
      <div className="flex gap-1 px-3 pb-2" role="radiogroup" aria-label="Border width">
        {[1, 2, 3, 4].map((w) => (
          <button
            key={w}
            type="button"
            role="radio"
            aria-checked={st.borderWidth === w}
            aria-label={`Border ${w}px`}
            onClick={() => updateStyle({ borderWidth: w === 2 ? undefined : w })}
            className={cn('flex h-9 w-full items-center justify-center rounded-sm transition-colors duration-[120ms]', st.borderWidth === w ? 'bg-brand-100 text-brand' : 'text-ink-2 hover:bg-surface-1')}
          >
            <span className="block w-8 rounded-full bg-current" style={{ height: w }} />
          </button>
        ))}
      </div>

      {(item.depth > 0 || item.parentId) && (
        <>
          <MenuLabel>Branch colour</MenuLabel>
          <div className={row}>
            <Swatch color={null} label="Theme colour" selected={!node.branchColor} onClick={() => setBranchColor(selectedId, null)} />
            {palette.map((c) => (
              <Swatch key={c} color={c} label={`Branch ${c}`} selected={node.branchColor === c} onClick={() => setBranchColor(selectedId, c)} />
            ))}
          </div>
        </>
      )}

      {node.parentId && (
        <>
          <MenuLabel>Connection to parent</MenuLabel>
          <div className={row}>
            <Swatch color={null} label="Branch colour" selected={!own.line?.color} onClick={() => updateStyle({ line: { color: undefined } })} />
            {swatches.map((c) => (
              <Swatch key={c} color={c} label={`Connection ${c}`} selected={own.line?.color === c} onClick={() => updateStyle({ line: { color: c } })} />
            ))}
          </div>
          <IconRadios<LineShape> label="Connection shape" value={st.line.shape} options={LINE_SHAPES} onChange={(shape) => updateStyle({ line: { shape } })} />
          <IconRadios<DashStyle> label="Connection dashes" value={st.line.dash} options={DASHES} onChange={(dash) => updateStyle({ line: { dash } })} />
          <div className="flex items-center gap-1 px-3 pb-2" role="radiogroup" aria-label="Connection thickness">
            {LINE_WIDTHS.map((w) => {
              const on = Math.round(st.line.scale * 2) === w
              return (
                <button
                  key={w}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  aria-label={`Thickness ${w}`}
                  onClick={() => updateStyle({ line: { width: w === 2 ? undefined : w } })}
                  className={cn('flex h-9 flex-1 items-center justify-center rounded-sm transition-colors duration-[120ms]', on ? 'bg-brand-100 text-brand' : 'text-ink-2 hover:bg-surface-1')}
                >
                  <span className="block w-6 rounded-full bg-current" style={{ height: Math.min(w, 8) }} />
                </button>
              )
            })}
          </div>
        </>
      )}

      <MenuLabel>Text</MenuLabel>
      <div className="flex items-center gap-1 px-3 pb-1">
        <div className="flex items-center rounded-md bg-surface-1">
          <button type="button" aria-label="Smaller text" className="mm-icon-btn" data-size="sm" onClick={() => updateStyle({ fontSize: Math.max(10, st.fontSize - 2) })}>
            <Minus size={16} />
          </button>
          <span className="w-9 text-center text-sm font-semibold tabular-nums" aria-live="polite">
            {st.fontSize}
          </span>
          <button type="button" aria-label="Larger text" className="mm-icon-btn" data-size="sm" onClick={() => updateStyle({ fontSize: Math.min(48, st.fontSize + 2) })}>
            <Plus size={16} />
          </button>
        </div>
        <button type="button" aria-label="Bold" aria-pressed={st.fontWeight >= 600} className="mm-icon-btn" onClick={() => updateStyle({ bold: st.fontWeight < 600 })}>
          <Bold size={18} />
        </button>
        <button type="button" aria-label="Italic" aria-pressed={st.italic} className="mm-icon-btn" onClick={() => updateStyle({ italic: !st.italic })}>
          <Italic size={18} />
        </button>
      </div>

      <div className="mt-1 border-t border-line px-3 pt-2 pb-1">
        <Button variant="ghost" size="sm" icon={<RotateCcw size={14} />} onClick={() => resetStyle(selectedId)}>
          Reset style
        </Button>
      </div>
    </div>
  )
}
