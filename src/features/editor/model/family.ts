import type { MindMap, MindMapNode, PersonDetails } from '@/types'
import type { NodeMap } from '@/utils/tree'
import { imageLabel } from './media'

/**
 * Family trees: who is whose spouse, whose child, and how a person is described.
 *
 * A spouse is a topic attached to its partner with `relation: 'spouse'`. Children always hang from the
 * *partner* (the person of the lineage) and name their other parent with `coParentId`, so removing a
 * spouse never removes the children. A spouse can have other unions too (an earlier or later marriage): those
 * spouses, and the children of those unions, hang from the spouse itself. The family of a spouse hangs from the spouse itself: one parent is
 * attached with `relation: 'parent'`, the other is the spouse of that one, brothers and sisters are its
 * children, and the grandparents are attached to either in the same way. In every other kind of map these helpers are neutral: there are
 * no spouses, so `partnerOf` is the topic itself and `offspringOf` is simply its children.
 */

export const UNNAMED = 'Unnamed'

export const isFamily = (map: Pick<MindMap, 'layout'> | null | undefined): boolean => map?.layout === 'family'
export const isSpouse = (n: MindMapNode | undefined): boolean => n?.relation === 'spouse'

/** The other half of the couple a spouse is attached to; anyone else is returned as is. */
export const partnerOf = (nodes: NodeMap, id: string): string => (isSpouse(nodes[id]) ? (nodes[id]!.parentId ?? id) : id)

/** How many generations below its parent topic someone is. */
export const generationStep = (n: MindMapNode): number => (n.relation === 'spouse' ? 0 : n.relation === 'parent' ? -1 : 1)

/** The person of the lineage, from anyone married to them, directly or through another marriage. */
export function lineageOf(nodes: NodeMap, id: string): string {
  let cur = id
  while (isSpouse(nodes[cur]) && nodes[cur]!.parentId) cur = nodes[cur]!.parentId!
  return cur
}

export const spousesOf = (nodes: NodeMap, id: string): string[] => (nodes[id]?.children ?? []).filter((c) => isSpouse(nodes[c]))
export const offspringOf = (nodes: NodeMap, id: string): string[] => (nodes[id]?.children ?? []).filter((c) => nodes[c] && !nodes[c]!.relation)
export const hasOffspring = (nodes: NodeMap, id: string): boolean => (nodes[id]?.children ?? []).some((c) => nodes[c] && !nodes[c]!.relation)

/** The parent attached above a spouse (or above another such parent), if any. */
export const attachedParentOf = (nodes: NodeMap, id: string): string | undefined => (nodes[id]?.children ?? []).find((c) => nodes[c]?.relation === 'parent')

/** The first known parent of a person, wherever it is attached. */
export function bloodParentOf(nodes: NodeMap, id: string): string | null {
  const n = nodes[id]
  return (n?.relation ? attachedParentOf(nodes, id) : n?.parentId) ?? null
}

/** Everyone this person is a parent of: its offspring, and the person it is attached to as a parent. */
export function childrenOf(nodes: NodeMap, id: string): string[] {
  const n = nodes[id]
  return n?.relation === 'parent' && n.parentId ? [n.parentId, ...offspringOf(nodes, id)] : offspringOf(nodes, id)
}

export interface Union {
  parent: string
  /** a spouse of `parent`; `null` = the other parent is unknown */
  other: string | null
}

/** Every pair of parents a child of a blended family can be given: all the unions around its own parents. */
export function unionsAround(nodes: NodeMap, parentId: string): Union[] {
  const people = [lineageOf(nodes, parentId)]
  for (let i = 0; i < people.length; i++) people.push(...spousesOf(nodes, people[i]!))
  return [...people.flatMap((parent) => spousesOf(nodes, parent).map((other) => ({ parent, other }))), ...people.map((parent) => ({ parent, other: null }))]
}

/** The spouse a child is attributed to when nothing says otherwise: the only one there is. */
export function onlySpouse(nodes: NodeMap, id: string): string | undefined {
  const s = spousesOf(nodes, id)
  return s.length === 1 ? s[0] : undefined
}

/** The other parent of a child (a spouse of its first parent), or `null` when unknown. */
export function otherParentOf(nodes: NodeMap, childId: string): string | null {
  const n = nodes[childId]
  const parent = bloodParentOf(nodes, childId)
  if (!n || !parent || n.coParentId === null) return null
  if (n.coParentId && isSpouse(nodes[n.coParentId]) && nodes[n.coParentId]!.parentId === parent) return n.coParentId
  return onlySpouse(nodes, parent) ?? null
}

/* ------------------------------------------------------------------ */
/* Description of a person                                             */
/* ------------------------------------------------------------------ */

const event = (symbol: string, year: number | string | undefined, place: string | undefined): string | null => {
  const what = [year === undefined ? '' : String(year).trim(), place?.trim() ?? ''].filter(Boolean).join(', ')
  return what ? `${symbol} ${what}` : null
}

/** ♂ / ♀, or nothing when the sex is not specified. U+FE0E asks for the plain glyph, not the emoji. */
export const sexSymbol = (p: PersonDetails | undefined): string => (p?.sex === 'male' ? '♂\uFE0E' : p?.sex === 'female' ? '♀\uFE0E' : '')

/** The lines written under a person's name: "née Martin", "° 1923, Lyon", "⚭ 1948, Nice", "div. 1960", "† 1998, Paris". */
export function personLines(p: PersonDetails = {}, { marriage, ended }: Pick<MindMapNode, 'marriage' | 'ended'> = {}): string[] {
  const maiden = p.maidenName?.trim()
  return [
    maiden ? `${p.sex === 'male' ? 'né' : 'née'} ${maiden}` : null,
    event('°', p.birthYear, p.birthPlace),
    event('⚭', marriage?.date, marriage?.place),
    event(marriage ? 'div.' : 'sep.', ended?.date, undefined),
    event('†', p.deathYear, p.deathPlace),
  ].filter((l): l is string => !!l)
}

export function withoutMe(p: PersonDetails): PersonDetails | undefined {
  const next = { ...p }
  delete next.isMe
  return Object.keys(next).length ? next : undefined
}

/** What a couple is, for lists: a sign and its meaning. "≠" for a separation, as ⚮ only means divorced. */
export function coupleSign(spouse: Pick<MindMapNode, 'marriage' | 'ended'>): { sign: string; label: string } {
  if (spouse.ended) return spouse.marriage ? { sign: '⚮', label: 'Divorced' } : { sign: '≠', label: 'Separated' }
  return spouse.marriage ? { sign: '⚭', label: 'Married' } : { sign: '&', label: 'Couple' }
}

/** Lists do not show who the two parents are: this says it when the parent has several unions. */
export function parentsNote(nodes: NodeMap, id: string): string | null {
  const parent = nodes[id]?.relation ? null : nodes[id]?.parentId
  if (!parent || spousesOf(nodes, parent).length + (isSpouse(nodes[parent]) ? 1 : 0) < 2) return null
  const other = otherParentOf(nodes, id)
  return `child of ${[parent, other].flatMap((p) => (p ? [nodes[p]!.text.trim() || UNNAMED] : [])).join(' and ')}`
}

/** One-line label for text formats; for an ordinary topic it is just its text. */
export function personLabel(n: MindMapNode, nodes: NodeMap = {}): string {
  const note = parentsNote(nodes, n.id)
  const facts = [...(n.person?.isMe ? ['me'] : []), ...personLines(n.person, n), ...(note ? [note] : [])]
  const sex = sexSymbol(n.person)
  return `${isSpouse(n) ? `${coupleSign(n).sign} ` : n.relation === 'parent' ? '↑ ' : ''}${n.text || imageLabel(n)}${sex ? ` ${sex}` : ''}${facts.length ? ` (${facts.join(' · ')})` : ''}`
}

/** What is wrong with the years, in plain words. The data is kept: this is a hint, not a refusal. */
export function personIssue(p: PersonDetails | undefined, currentYear = new Date().getFullYear()): string | null {
  if (!p) return null
  if ((p.birthYear ?? 0) > currentYear || (p.deathYear ?? 0) > currentYear) return 'This year is in the future.'
  if (p.birthYear !== undefined && p.deathYear !== undefined && p.deathYear < p.birthYear) return 'The year of death is before the year of birth.'
  return null
}

/* ------------------------------------------------------------------ */
/* Repair                                                              */
/* ------------------------------------------------------------------ */

/** Re-establishes the family invariants of imported data, in place. Runs after the tree itself is sound. */
export function repairFamily(nodes: NodeMap): void {
  for (const n of Object.values(nodes)) {
    if (!isSpouse(n)) continue
    const parent = n.parentId ? nodes[n.parentId] : undefined
    // a spouse needs a partner: otherwise it is an ordinary person
    if (!parent) {
      delete n.relation
      continue
    }
    // the children of this couple belong to the partner; only those of another union stay here
    const up = attachedParentOf(nodes, n.id)
    const own = n.children.filter((c) => {
      const child = nodes[c]!
      if (c === up || isSpouse(child)) return true
      return child.relation !== 'parent' && child.coParentId !== parent.id && (child.coParentId !== undefined || !!onlySpouse(nodes, n.id))
    })
    for (const c of n.children) {
      if (own.includes(c)) continue
      const child = nodes[c]!
      child.parentId = parent.id
      delete child.relation
      child.coParentId = n.id
      parent.children.push(c)
    }
    n.children = own
  }
  // a parent can only be attached to a spouse or to another attached parent, one each: otherwise it is a child
  for (let changed = true; changed; ) {
    changed = false
    for (const n of Object.values(nodes)) {
      if (n.relation !== 'parent') continue
      if (n.parentId && nodes[n.parentId]?.relation && attachedParentOf(nodes, n.parentId) === n.id) continue
      delete n.relation
      changed = true
    }
  }
  let me = false
  for (const n of Object.values(nodes)) {
    if (!isSpouse(n)) {
      delete n.marriage
      delete n.ended
    }
    if (n.person?.isMe) {
      if (me) n.person = withoutMe(n.person)
      me = true
    }
  }
  for (const n of Object.values(nodes)) {
    if (n.coParentId === undefined) continue
    const co = n.coParentId === null ? null : nodes[n.coParentId]
    const parent = bloodParentOf(nodes, n.id)
    if (!parent || (co !== null && !(co && isSpouse(co) && co.parentId === parent))) {
      if (isSpouse(nodes[parent ?? ''])) n.coParentId = null
      else delete n.coParentId
    }
  }
}
