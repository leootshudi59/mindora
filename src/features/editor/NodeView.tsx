import { memo, useLayoutEffect, useRef, type CSSProperties } from 'react'
import { Minus, Plus } from 'lucide-react'
import type { MapNode } from '@/types'
import { useEditorStore } from '@/store/editorStore'
import type { AnimatedItem } from './engine/useAnimatedLayout'
import { lucideIcons } from './icons'

interface Props {
  item: AnimatedItem
  node: MapNode
  selected: boolean
  editing: boolean
  hidden: boolean
  dim: boolean
  /** 0 = no match, 1 = search match, 2 = current search match */
  match: 0 | 1 | 2
  readOnly: boolean
}

function NodeIcon({ icon }: { icon: NonNullable<MapNode['icon']> }) {
  if (icon.kind === 'emoji') return <span className="mm-node__icon" aria-hidden="true">{icon.value}</span>
  const Cmp = lucideIcons[icon.value]
  return (
    <span className="mm-node__icon" aria-hidden="true">
      {Cmp ? <Cmp size={16} strokeWidth={2.25} /> : null}
    </span>
  )
}

export const NodeView = memo(function NodeView({ item, node, selected, editing, hidden, dim, match, readOnly }: Props) {
  const st = item.style
  const areaRef = useRef<HTMLTextAreaElement>(null)
  const draft = useEditorStore((s) => (editing && s.editing?.id === item.id ? s.editing.draft : ''))

  useLayoutEffect(() => {
    if (editing && areaRef.current) {
      const el = areaRef.current
      el.focus({ preventScroll: true })
      if (el.value) el.select()
    }
    // focus once when entering edit mode
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing])

  const side = item.side === 'center' ? 'right' : item.side
  const isLine = st.shape === 'line' && !st.fill
  const body: CSSProperties = {
    background: st.fill ?? 'transparent',
    color: st.color,
    borderRadius: st.radius,
    padding: `0 ${st.padX}px`,
    fontSize: st.fontSize,
    fontWeight: st.fontWeight,
    fontStyle: st.italic ? 'italic' : 'normal',
    ...(isLine ? { borderBottom: `2px solid ${st.border ?? st.branchColor}` } : st.border ? { border: `2px solid ${st.border}` } : {}),
  }
  const handleTop = isLine ? 'calc(100% - 1px)' : '50%'
  const showAdd = selected && !editing && !readOnly
  const lineCount = Math.max(1, item.lines.length)

  const store = useEditorStore.getState

  return (
    <div
      className="mm-node"
      data-node-id={item.id}
      data-selected={selected ? 'true' : undefined}
      data-editing={editing ? 'true' : undefined}
      data-hidden={hidden ? 'true' : undefined}
      data-dim={dim ? 'true' : undefined}
      data-match={match === 1 ? 'true' : undefined}
      data-match-active={match === 2 ? 'true' : undefined}
      style={{
        width: item.w,
        height: item.h,
        transform: `translate3d(${item.x}px, ${item.y}px, 0)`,
        opacity: item.appear < 1 ? item.appear : undefined,
        ['--mm-handle-top' as string]: handleTop,
        ['--badge-color' as string]: st.branchColor,
      }}
      onClick={(e) => {
        if (readOnly) return
        e.stopPropagation()
        store().select(item.id)
      }}
      onDoubleClick={(e) => {
        if (readOnly) return
        e.stopPropagation()
        store().startEdit(item.id)
      }}
    >
      <div className="mm-node__body" style={body}>
        {node.icon && <NodeIcon icon={node.icon} />}
        {editing ? (
          <textarea
            ref={areaRef}
            className="mm-node__input"
            rows={lineCount}
            style={{ height: lineCount * st.fontSize * 1.3 }}
            value={draft}
            aria-label="Topic text"
            spellCheck={false}
            onChange={(e) => store().setDraft(e.target.value)}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            onBlur={() => {
              // a stale textarea (unmounted during Tab/Enter) must not commit the *next* topic
              if (store().editing?.id === item.id) store().commitEdit()
            }}
            onKeyDown={(e) => {
              e.stopPropagation()
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                store().commitEdit()
              } else if (e.key === 'Escape') {
                e.preventDefault()
                store().cancelEdit()
              } else if (e.key === 'Tab') {
                e.preventDefault()
                const id = item.id
                store().commitEdit()
                if (store().map?.nodes[id]) store().addChild(id)
              }
            }}
          />
        ) : (
          <span className="mm-node__text">{item.lines.join('\n')}</span>
        )}
      </div>

      {item.hasChildren && !readOnly && (
        <button
          type="button"
          className="mm-badge"
          data-side={side}
          data-open={item.collapsed ? undefined : 'true'}
          aria-label={item.collapsed ? `Expand ${item.descendants} hidden topics` : 'Collapse branch'}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation()
            store().toggleCollapse(item.id)
          }}
        >
          {item.collapsed ? item.descendants : <Minus size={12} strokeWidth={3} />}
        </button>
      )}
      {showAdd && (
        <button
          type="button"
          className="mm-add"
          data-side={side}
          data-offset={item.hasChildren ? 'true' : undefined}
          aria-label="Add child topic"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation()
            store().addChild(item.id)
          }}
        >
          <Plus size={14} strokeWidth={3} />
        </button>
      )}
    </div>
  )
})
