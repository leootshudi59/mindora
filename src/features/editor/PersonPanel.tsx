import { useEffect, useRef } from 'react'
import { Baby, Heart, ImagePlus, UserPlus, X } from 'lucide-react'
import { Button } from '@/components/Button'
import { IconButton } from '@/components/IconButton'
import { SelectField, TextField } from '@/components/TextField'
import { useBreakpoint } from '@/hooks/useMediaQuery'
import { PERSON_PANEL_MIN_CANVAS, useEditorStore } from '@/store/editorStore'
import type { MindMap, PersonDetails } from '@/types'
import { cn } from '@/utils/cn'
import { layoutFor } from './engine/layoutCache'
import { bloodParentOf, isFamily, isSpouse, otherParentOf, partnerOf, personIssue, spousesOf, unionsAround, UNNAMED } from './model/family'
import { imageOf } from './model/media'
import { canAddParent } from './model/operations'
import { pickImages, useImageUrl } from '@/features/media/images'

const nameOf = (map: MindMap, id: string) => map.nodes[id]?.text.trim() || UNNAMED

/** "Spouse of Jean", "Child of Jean and Marie"… */
function relationOf(map: MindMap, id: string): string {
  const n = map.nodes[id]!
  if (!n.parentId) return 'Oldest generation'
  const parent = bloodParentOf(map.nodes, id)
  const other = otherParentOf(map.nodes, id)
  const childOf = parent ? `hild of ${nameOf(map, parent)}${other ? ` and ${nameOf(map, other)}` : ''}` : ''
  if (!n.relation) return `C${childOf}`
  return `${isSpouse(n) ? (n.ended ? 'Former spouse' : 'Spouse') : 'Parent'} of ${nameOf(map, n.parentId)}${childOf ? ` · c${childOf}` : ''}`
}

function Check({ label, describe, checked, onChange }: { label: string; /** full name for screen readers, when the label relies on its place */ describe?: string; checked: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="mb-3 flex items-center gap-2.5 text-sm font-medium">
      <input type="checkbox" className="size-4 shrink-0 accent-[var(--mm-brand)]" aria-label={describe} checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="min-w-0 truncate">{label}</span>
    </label>
  )
}

function Photo({ id, assetId }: { id: string; assetId: string | null }) {
  const url = useImageUrl(assetId ?? '')
  const addImages = useEditorStore((s) => s.addImages)
  const removeImage = useEditorStore((s) => s.removeImage)
  const choose = async () => {
    const files = await pickImages()
    if (files.length) await addImages(files, { nodeId: id, replace: true })
  }
  return (
    <div className="mb-3 -ml-2 flex items-center gap-1">
      {assetId && url && <img src={url} alt="" className="mr-1 ml-2 size-10 rounded-sm object-cover" />}
      <Button type="button" variant="ghost" size="sm" icon={<ImagePlus size={16} />} onClick={() => void choose()}>
        {assetId ? 'Change photo…' : 'Add photo…'}
      </Button>
      {assetId && (
        <Button type="button" variant="ghost" size="sm" aria-label="Remove photo" onClick={() => removeImage(id)}>
          Remove
        </Button>
      )}
    </div>
  )
}

function Fields({ map, id }: { map: MindMap; id: string }) {
  const node = map.nodes[id]!
  const draft = useEditorStore((s) => (s.editing?.id === id ? s.editing.draft : null))
  const focusName = useEditorStore((s) => s.personFocus === id)
  const updatePerson = useEditorStore((s) => s.updatePerson)
  const addRelative = useEditorStore((s) => s.addRelative)
  const setOtherParent = useEditorStore((s) => s.setOtherParent)
  const setParents = useEditorStore((s) => s.setParents)
  const setMe = useEditorStore((s) => s.setMe)
  const updateMarriage = useEditorStore((s) => s.updateMarriage)
  const updateUnionEnd = useEditorStore((s) => s.updateUnionEnd)
  const clearPersonFocus = useEditorStore((s) => s.clearPersonFocus)
  const nameRef = useRef<HTMLInputElement>(null)
  // everything typed during one visit of a field is one undo step
  const visit = useRef(0)
  const startVisit = () => {
    visit.current = Date.now()
  }

  useEffect(() => {
    if (!focusName) return
    nameRef.current?.focus({ preventScroll: true })
    clearPersonFocus()
  }, [focusName, clearPersonFocus])

  const p = node.person ?? {}
  const text = (field: 'maidenName' | 'birthPlace' | 'deathPlace') => ({
    value: p[field] ?? '',
    onFocus: startVisit,
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => updatePerson(id, { [field]: e.target.value || undefined }, `${field}:${visit.current}`),
  })
  const year = (field: 'birthYear' | 'deathYear') => ({
    value: p[field] ?? '',
    inputMode: 'numeric' as const,
    placeholder: 'Year',
    onFocus: startVisit,
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
      const digits = e.target.value.replace(/\D/g, '').slice(0, 4)
      updatePerson(id, { [field]: Number(digits) || undefined } as Partial<PersonDetails>, `${field}:${visit.current}`)
    },
  })
  const issue = personIssue(node.person)
  const parent = bloodParentOf(map.nodes, id)
  const spouses = parent ? spousesOf(map.nodes, parent) : []
  // the couples this person is in; each one is described by its attached spouse
  const couples = [...(isSpouse(node) ? [id] : []), ...spousesOf(map.nodes, id)]
  // blended family: the parents can be any couple around, not only another spouse of the same parent
  const unions = parent && !node.relation ? unionsAround(map.nodes, parent) : []
  const blended = unions.some((u) => u.other && isSpouse(map.nodes[u.parent]))

  return (
    <>
      <TextField ref={nameRef} label="Name" value={draft ?? node.text} placeholder={UNNAMED} autoComplete="off" spellCheck={false} onFocus={startVisit} onChange={(e) => updatePerson(id, { name: e.target.value }, `name:${visit.current}`)} />
      <Photo id={id} assetId={imageOf(node)?.assetId ?? null} />
      <Check label="This is me" checked={!!p.isMe} onChange={(on) => setMe(on ? id : null)} />
      <div className="mb-3">
        <SelectField label="Sex" value={p.sex ?? ''} onChange={(e) => updatePerson(id, { sex: (e.target.value || undefined) as PersonDetails['sex'] }, `sex:${Date.now()}`)}>
          <option value="">Not specified</option>
          <option value="female">Female</option>
          <option value="male">Male</option>
        </SelectField>
      </div>
      <TextField label={p.sex === 'male' ? 'Né (birth name, if changed)' : 'Née (maiden name, if married)'} autoComplete="off" spellCheck={false} {...text('maidenName')} />
      <div className="grid grid-cols-[76px_minmax(0,1fr)] gap-x-2">
        <TextField label="Birth" aria-label="Year of birth" autoComplete="off" {...year('birthYear')} />
        <TextField label="Place" aria-label="Place of birth" autoComplete="off" {...text('birthPlace')} />
        <TextField label="Death" aria-label="Year of death" autoComplete="off" {...year('deathYear')} />
        <TextField label="Place" aria-label="Place of death" autoComplete="off" {...text('deathPlace')} />
      </div>
      {issue && (
        <p role="alert" className="m-0 mt-2 text-xs font-medium text-danger">
          {issue}
        </p>
      )}
      {couples.map((c) => {
        const { marriage, ended } = map.nodes[c]!
        const end = marriage ? { done: 'Divorced', what: 'Divorce' } : { done: 'Separated', what: 'Separation' }
        const other = nameOf(map, c === id ? partnerOf(map.nodes, c) : c)
        const field = (key: 'date' | 'place') => ({
          value: marriage?.[key] ?? '',
          autoComplete: 'off',
          spellCheck: false,
          onFocus: startVisit,
          onChange: (e: React.ChangeEvent<HTMLInputElement>) => updateMarriage(c, { [key]: e.target.value || undefined }, `${key}:${visit.current}`),
        })
        return (
          <div key={c} className="mt-3">
            <Check label={`Married to ${other}`} checked={!!marriage} onChange={(on) => updateMarriage(c, on ? {} : null, `married:${Date.now()}`)} />
            {marriage && (
              <div className="grid grid-cols-2 gap-x-2">
                <TextField label="Marriage" aria-label={`Date of marriage with ${other}`} placeholder="Date or year" {...field('date')} />
                <TextField label="Place" aria-label={`Place of marriage with ${other}`} {...field('place')} />
              </div>
            )}
            <Check label={end.done} describe={`${end.done} from ${other}`} checked={!!ended} onChange={(on) => updateUnionEnd(c, on ? {} : null, `ended:${Date.now()}`)} />
            {ended && (
              <TextField
                label={end.what}
                aria-label={`Date of ${end.what.toLowerCase()} from ${other}`}
                placeholder="Date or year"
                autoComplete="off"
                spellCheck={false}
                value={ended.date ?? ''}
                onFocus={startVisit}
                onChange={(e) => updateUnionEnd(c, { date: e.target.value || undefined }, `date:${visit.current}`)}
              />
            )}
            {couples.length > 1 && (
              <Button type="button" variant="ghost" size="sm" className="-ml-2 max-w-full" icon={<Baby size={16} />} onClick={() => addRelative('child', c)}>
                <span className="truncate">Add child with {other}</span>
              </Button>
            )}
          </div>
        )
      })}
      {blended ? (
        <div className="mt-3">
          <SelectField
            label="Parents"
            value={unions.findIndex((u) => u.parent === parent && u.other === otherParentOf(map.nodes, id))}
            onChange={(e) => setParents(id, unions[Number(e.target.value)]!)}
          >
            {unions.map((u, i) => (
              <option key={`${u.parent}|${u.other}`} value={i}>
                {nameOf(map, u.parent)} {u.other ? `and ${nameOf(map, u.other)}` : '(other parent unknown)'}
              </option>
            ))}
          </SelectField>
        </div>
      ) : spouses.length > 0 && (
        <div className="mt-3">
          <SelectField label="Other parent" value={otherParentOf(map.nodes, id) ?? ''} onChange={(e) => setOtherParent(id, e.target.value || null)}>
            {spouses.map((s) => (
              <option key={s} value={s}>
                {nameOf(map, s)}
              </option>
            ))}
            <option value="">Unknown</option>
          </SelectField>
        </div>
      )}
      <div className="mt-3 flex gap-1 border-t border-line pt-2">
        <Button type="button" variant="ghost" size="sm" className="flex-1" icon={<Heart size={16} />} aria-label="Add spouse" onClick={() => addRelative('spouse', id)}>
          Spouse
        </Button>
        <Button type="button" variant="ghost" size="sm" className="flex-1" icon={<Baby size={16} />} aria-label="Add child" onClick={() => addRelative('child', id)}>
          Child
        </Button>
        {canAddParent(map.nodes, id) && (
          <Button type="button" variant="ghost" size="sm" className="flex-1" icon={<UserPlus size={16} />} aria-label="Add parent" onClick={() => addRelative('parent', id)}>
            Parent
          </Button>
        )}
      </div>
    </>
  )
}

/**
 * Family tree: the details of the selected person. Clicking a person opens it; it is not modal, so the
 * tree stays usable and every change is visible at once.
 */
export function PersonPanel() {
  const map = useEditorStore((s) => s.map)
  const id = useEditorStore((s) => (s.personOpen && !s.drag && s.selectedIds.length === 1 ? s.selectedId : null))
  const setOpen = useEditorStore((s) => s.setPersonOpen)
  const phone = useBreakpoint() === 'phone'
  const ref = useRef<HTMLElement>(null)
  const shown = isFamily(map) && id && map!.nodes[id] ? id : null

  // Keep everyone reachable next to the panel: a tree that was entirely in view stays entirely in view,
  // otherwise (zoomed in) only the person is brought back. Delayed after a click so that a double-click still lands on it.
  useEffect(() => {
    if (!shown) return
    const added = useEditorStore.getState().personFocus === shown
    const t = setTimeout(
      () => {
        const s = useEditorStore.getState()
        const panel = ref.current
        const layout = s.map && layoutFor(s.map)
        const it = layout?.items[shown]
        if (!layout || !it || !panel || s.drag || s.selectedId !== shown) return
        const c = s.camera
        const onScreen = (x: number, y: number, w: number, h: number) => ({ l: c.x + x * c.k, t: c.y + y * c.k, r: c.x + (x + w) * c.k, b: c.y + (y + h) * c.k })
        const area = phone ? { l: 12, t: 124, r: s.canvas.w - 12, b: panel.offsetTop - 16 } : { l: 24, t: 76, r: panel.offsetLeft - 24, b: s.canvas.h - 76 }
        const { bounds } = layout
        const tree = onScreen(bounds.minX, bounds.minY, bounds.maxX - bounds.minX, bounds.maxY - bounds.minY)
        const allInView = tree.l >= 0 && tree.t >= 0 && tree.r <= s.canvas.w && tree.b <= s.canvas.h
        const fits = tree.r - tree.l <= area.r - area.l && tree.b - tree.t <= area.b - area.t
        if (allInView && !fits && s.canvas.w >= PERSON_PANEL_MIN_CANVAS) {
          s.fit()
          return
        }
        const box = allInView && fits ? tree : onScreen(it.x, it.y, it.w, it.h)
        const dx = Math.max(area.l - box.l, Math.min(0, area.r - box.r))
        const dy = Math.max(area.t - box.t, Math.min(0, area.b - box.b))
        if (dx || dy) s.setCamera({ ...c, x: c.x + dx, y: c.y + dy }, true)
      },
      added ? 0 : 260,
    )
    return () => clearTimeout(t)
  }, [shown, phone])

  if (!shown || !map) return null
  return (
    <aside
      ref={ref}
      data-person-panel
      aria-label="Person"
      className={cn('mm-float absolute flex flex-col overflow-hidden', phone ? 'inset-x-3 bottom-[calc(68px+env(safe-area-inset-bottom))] max-h-[42dvh]' : 'top-[68px] right-3 max-h-[calc(100%-136px)] w-[300px]')}
      style={{ zIndex: 'var(--mm-z-panel)' as unknown as number }}
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        if (e.key === 'Escape') setOpen(false)
        else if (e.key === 'Enter' && e.target instanceof HTMLInputElement) e.target.blur()
      }}
    >
      <header className="flex items-start gap-2 pt-3 pr-2 pb-2 pl-4">
        <div className="min-w-0 flex-1">
          <h2 className="m-0 text-sm leading-5 font-bold">Person</h2>
          <p className="m-0 truncate text-xs text-ink-3">{relationOf(map, shown)}</p>
        </div>
        <IconButton label="Close" size="sm" noTooltip onClick={() => setOpen(false)}>
          <X size={16} />
        </IconButton>
      </header>
      <div className="overflow-y-auto px-4 pb-3">
        <Fields key={shown} map={map} id={shown} />
      </div>
    </aside>
  )
}
