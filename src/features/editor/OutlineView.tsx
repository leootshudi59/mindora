import { useEffect, useRef } from 'react'
import { ChevronRight } from 'lucide-react'
import { useEditorStore } from '@/store/editorStore'
import { cn } from '@/utils/cn'
import { layoutFor } from './engine/layoutCache'
import { coupleSign, hasOffspring, isSpouse, parentsNote, personLines, sexSymbol } from './model/family'
import { useFontsEpoch } from '@/hooks/useFontsEpoch'
import { imageOf } from './model/media'
import { useImageUrl } from '@/features/media/images'

function Thumb({ assetId, alt }: { assetId: string; alt?: string }) {
  const url = useImageUrl(assetId, true)
  return url ? <img src={url} alt={alt ?? ''} title={alt} className="ml-1 size-7 shrink-0 rounded-sm object-cover" /> : null
}

function Row({ id, depth, color }: { id: string; depth: number; color: string }) {
  const node = useEditorStore((s) => s.map?.nodes[id])
  const parents = useEditorStore((s) => s.map && parentsNote(s.map.nodes, id))
  const hasKids = useEditorStore((s) => !!s.map && hasOffspring(s.map.nodes, id))
  const isEditing = useEditorStore((s) => s.editing?.id === id)
  const draft = useEditorStore((s) => (s.editing?.id === id ? s.editing.draft : ''))
  const selected = useEditorStore((s) => s.selectedId === id)
  const ref = useRef<HTMLInputElement>(null)
  const st = useEditorStore.getState

  useEffect(() => {
    if (isEditing && document.activeElement !== ref.current) ref.current?.focus()
  }, [isEditing])

  if (!node) return null
  const spouse = isSpouse(node)
  const image = imageOf(node)
  const isRoot = depth === 0 && !spouse
  const facts = [node.person?.isMe && 'me', sexSymbol(node.person), ...personLines(node.person, node), parents].filter(Boolean).join(' · ')
  const focusSibling = (dir: 1 | -1) => {
    const inputs = Array.from(document.querySelectorAll<HTMLInputElement>('[data-outline-id]'))
    inputs[inputs.indexOf(ref.current!) + dir]?.focus()
  }

  return (
    <div className={cn('mm-outline-row group flex items-center gap-1 rounded-md pr-2', selected && 'bg-brand-50')} style={{ paddingLeft: depth * 28 }}>
      <button
        type="button"
        aria-label={node.collapsed ? 'Expand' : 'Collapse'}
        aria-expanded={hasKids ? !node.collapsed : undefined}
        disabled={!hasKids}
        onClick={() => st().toggleCollapse(id)}
        className="flex size-7 shrink-0 items-center justify-center rounded-sm text-ink-3 enabled:hover:bg-surface-2"
      >
        {hasKids ? <ChevronRight size={16} className={cn('transition-transform duration-[120ms]', !node.collapsed && 'rotate-90')} /> : <span className="size-1.5 rounded-full" style={{ background: color }} />}
      </button>
      {spouse ? (
        <span className="shrink-0 text-sm leading-none text-ink-3" title={coupleSign(node).label}>
          {coupleSign(node).sign}
        </span>
      ) : node.relation === 'parent' ? (
        <span className="shrink-0 text-sm leading-none text-ink-3" title="Parent">
          ↑
        </span>
      ) : (
        <span className="size-2.5 shrink-0 rounded-full" style={{ background: color }} aria-hidden="true" />
      )}
      {image && <Thumb assetId={image.assetId} alt={image.alt} />}
      <input
        ref={ref}
        data-outline-id={id}
        value={isEditing ? draft : node.text}
        aria-label={`Topic level ${depth + 1}`}
        spellCheck={false}
        placeholder={image?.alt ?? (image ? 'Image' : 'Topic')}
        className={cn('h-10 min-w-0 flex-1 bg-transparent px-2 outline-none placeholder:text-ink-4', isRoot ? 'text-2xl font-bold' : depth === 1 ? 'text-base font-semibold' : 'text-base font-medium')}
        onFocus={() => {
          if (!isEditing) st().startEdit(id)
        }}
        onChange={(e) => st().setDraft(e.target.value)}
        onBlur={() => {
          if (st().editing?.id === id) st().commitEdit()
        }}
        onKeyDown={(e) => {
          e.stopPropagation()
          if (e.key === 'Enter') {
            e.preventDefault()
            st().commitEdit()
            st().addSibling(id)
          } else if (e.key === 'Escape') {
            e.preventDefault()
            st().cancelEdit()
            ref.current?.blur()
          } else if (e.key === 'Tab') {
            e.preventDefault()
            st().commitEdit()
            if (e.shiftKey) st().outdent(id)
            else st().indent(id)
            st().startEdit(id)
          } else if (e.key === 'ArrowDown') {
            e.preventDefault()
            focusSibling(1)
          } else if (e.key === 'ArrowUp') {
            e.preventDefault()
            focusSibling(-1)
          } else if (e.key === 'Backspace' && !isRoot && !hasKids && !image && (isEditing ? draft : node.text) === '') {
            e.preventDefault()
            const prev = ref.current && (Array.from(document.querySelectorAll<HTMLInputElement>('[data-outline-id]'))[Array.from(document.querySelectorAll('[data-outline-id]')).indexOf(ref.current) - 1] ?? null)
            st().cancelEdit()
            st().deleteNode(id)
            const target = prev?.dataset.outlineId
            if (target) st().startEdit(target)
          }
        }}
      />
      {facts && <span className="max-w-[45%] shrink-0 truncate text-xs text-ink-3">{facts}</span>}
    </div>
  )
}

/** Outline View — the same map as an editable, indented list. */
export function OutlineView() {
  const map = useEditorStore((s) => s.map)
  useFontsEpoch()
  if (!map) return null
  const layout = layoutFor(map)
  // indentation follows the structure, not the generation: attached parents are listed under their child
  const indent: Record<string, number> = {}
  for (const id of layout.order) {
    const it = layout.items[id]!
    // the other unions of someone who married in are listed under them, one step in, and their children one more
    const inside = it.parentId && layout.items[it.parentId]!.side === 'spouse' && it.side !== 'up' ? 1 : 0
    indent[id] = it.parentId ? indent[it.parentId]! + (it.side === 'spouse' ? 0 : 1) + inside : it.depth
  }
  return (
    <div className="absolute inset-0 overflow-y-auto bg-surface pt-[120px] pb-[96px] sm:pt-[88px]" data-testid="outline">
      <div className="mx-auto max-w-[780px] px-4 sm:px-8" role="tree" aria-label="Outline">
        {layout.order.map((id) => (
          <Row key={id} id={id} depth={indent[id]!} color={layout.items[id]!.style.branchColor} />
        ))}
      </div>
    </div>
  )
}
