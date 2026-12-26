import { memo, useLayoutEffect, useRef, type CSSProperties } from 'react'
import { Link2, Minus, Plus, StickyNote } from 'lucide-react'
import type { MindMapNode } from '@/types'
import { useEditorStore } from '@/store/editorStore'
import type { AnimatedItem } from './engine/useAnimatedLayout'
import { lucideIcons } from './icons'
import { imageOf } from './model/media'
import { TopicPicture } from '@/features/media/TopicPicture'

interface Props {
  item: AnimatedItem
  node: MindMapNode
  selected: boolean
  /** the primary selected topic (the one the toolbar belongs to) */
  primary: boolean
  editing: boolean
  hidden: boolean
  dim: boolean
  /** 0 = no match, 1 = search match, 2 = current search match */
  match: 0 | 1 | 2
  readOnly: boolean
  /** being dragged (with its branch) */
  lifted: boolean
  /** the branch being dragged would become a child of this topic */
  dropTarget: boolean
  connectSource: boolean
  connecting: boolean
}

function NodeIcon({ icon }: { icon: NonNullable<MindMapNode['icon']> }) {
  if (icon.kind === 'emoji') return <span className="mm-node__icon" aria-hidden="true">{icon.value}</span>
  const Cmp = lucideIcons[icon.value]
  return (
    <span className="mm-node__icon" aria-hidden="true">
      {Cmp ? <Cmp size={16} strokeWidth={2.25} /> : null}
    </span>
  )
}

export const NodeView = memo(function NodeView({ item, node, selected, primary, editing, hidden, dim, match, readOnly, lifted, dropTarget, connectSource, connecting }: Props) {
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

  const person = item.details
  const side = person ? 'down' : item.side === 'center' ? 'right' : item.side
  const image = item.image ? imageOf(node) : null
  const isLine = st.shape === 'line' && !st.fill
  const body: CSSProperties = {
    background: st.fill ?? 'transparent',
    color: st.color,
    borderRadius: st.radius,
    padding: image ? 0 : `0 ${st.padX}px`,
    fontSize: st.fontSize,
    fontWeight: st.fontWeight,
    fontStyle: st.italic ? 'italic' : 'normal',
    ...(isLine ? { borderBottom: `${st.borderWidth}px solid ${st.border ?? st.branchColor}` } : st.border ? { border: `${st.borderWidth}px solid ${st.border}` } : {}),
  }
  const handleTop = isLine ? 'calc(100% - 1px)' : '50%'
  const showAdd = primary && selected && !editing && !readOnly
  const lineCount = Math.max(1, item.lines.length)

  const store = useEditorStore.getState

  const text = editing ? (
      <textarea
        ref={areaRef}
        className="mm-node__input"
        rows={lineCount}
        style={{ height: lineCount * st.fontSize * 1.3 }}
        value={draft}
        aria-label={person ? 'Name' : 'Topic text'}
        spellCheck={false}
        onChange={(e) => store().setDraft(e.target.value)}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
        onBlur={(e) => {
          // a stale textarea (unmounted during Tab/Enter) must not commit the *next* topic
          if (store().editing?.id === item.id) store().commitEdit({ keepEmpty: !!e.relatedTarget?.closest('[data-person-panel]') })
        }}
        onKeyDown={(e) => {
          e.stopPropagation()
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault()
            store().commitEdit()
          } else if (e.key === 'Escape') {
            e.preventDefault()
            store().cancelEdit()
          } else if ((e.metaKey || e.ctrlKey) && !e.altKey && (e.key === 'b' || e.key === 'B' || e.key === 'i' || e.key === 'I')) {
            // bold / italic apply to the whole topic and show immediately
            e.preventDefault()
            if (e.key.toLowerCase() === 'b') store().toggleBold()
            else store().toggleItalic()
          } else if (e.key === 'Tab') {
            e.preventDefault()
            const id = item.id
            store().commitEdit()
            if (store().map?.nodes[id]) store().addChild(id)
          }
        }}
      />
    ) : (
      <span className="mm-node__text" data-unnamed={person && !node.text.trim() ? 'true' : undefined}>
        {item.lines.join('\n')}
      </span>
    )

  const content = (
    <>
      {node.icon && <NodeIcon icon={node.icon} />}
      {person ? (
        <span className="mm-node__person">
          {text}
          {person.length > 0 && <span className="mm-node__facts">{person.join('\n')}</span>}
        </span>
      ) : (
        text
      )}
      {!editing && (node.link || node.notes) && (
        <span className="mm-node__marks">
          {node.link && (
            <a
              className="mm-node__mark"
              href={node.link}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Open link ${node.link}`}
              title={node.link}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
              onDoubleClick={(e) => e.stopPropagation()}
            >
              <Link2 size={14} strokeWidth={2.25} />
            </a>
          )}
          {node.notes && (
            <button
              type="button"
              className="mm-node__mark"
              aria-label="Open notes"
              title="Notes"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation()
                store().select(item.id)
                store().setNotesFor(item.id)
              }}
              onDoubleClick={(e) => e.stopPropagation()}
            >
              <StickyNote size={14} strokeWidth={2.25} />
            </button>
          )}
        </span>
      )}
    </>
  )

  return (
    <div
      className="mm-node"
      data-node-id={item.id}
      data-selected={selected ? 'true' : undefined}
      data-primary={primary && selected ? 'true' : undefined}
      data-lifted={lifted ? 'true' : undefined}
      data-drop={dropTarget ? 'true' : undefined}
      data-connect-source={connectSource ? 'true' : undefined}
      data-connecting={connecting ? 'true' : undefined}
      data-editing={editing ? 'true' : undefined}
      data-hidden={hidden ? 'true' : undefined}
      data-dim={dim ? 'true' : undefined}
      data-match={match === 1 ? 'true' : undefined}
      data-match-active={match === 2 ? 'true' : undefined}
      style={{
        width: item.w,
        height: item.h,
        transform: `translate3d(${item.x}px, ${item.y}px, 0)`,
        opacity: item.appear !== undefined && item.appear < 1 ? item.appear : undefined,
        ['--mm-handle-top' as string]: handleTop,
        ['--badge-color' as string]: st.branchColor,
      }}
      onClick={(e) => {
        if (readOnly) return
        e.stopPropagation()
        const s = store()
        if (s.connectMode) s.completeConnect(item.id)
        else if (e.shiftKey || e.metaKey || e.ctrlKey) s.toggleSelect(item.id)
        else s.select(item.id)
      }}
      onDoubleClick={(e) => {
        if (readOnly) return
        e.stopPropagation()
        store().startEdit(item.id)
      }}
    >
      <div className="mm-node__body" style={body} data-person={person ? 'true' : undefined} data-image={image ? 'true' : undefined}>
        {image ? (
          <>
            <TopicPicture nodeId={item.id} image={image} resizable={showAdd} />
            {item.image!.rowH > 0 && (
              <span className="mm-node__row" style={{ height: item.image!.rowH, padding: `0 ${st.padX}px` }}>
                {content}
              </span>
            )}
          </>
        ) : (
          content
        )}
      </div>

      {person && node.person?.isMe && <span className="mm-node__me">Me</span>}
      {item.hasChildren && !readOnly && (
        <button
          type="button"
          className="mm-badge"
          data-side={side}
          data-open={item.collapsed ? undefined : 'true'}
          aria-label={item.collapsed ? `Expand ${item.descendants} hidden ${person ? 'people' : 'topics'}` : 'Collapse branch'}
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
          aria-label={person ? 'Add child' : 'Add child topic'}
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
