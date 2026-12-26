import type { MindMap, MindMapNode, PersonDetails } from '@/types'
import type { NodeMap } from '@/utils/tree'

/**
 * Family trees: who is whose spouse, whose child, and how a person is described.
 *
 * A spouse is a topic attached to its partner with `relation: 'spouse'`. Children always hang from the
 * *partner* (the person of the lineage) and name their other parent with `coParentId`, so removing a
 * spouse never removes the children. In every other kind of map these helpers are neutral: there are
 * no spouses, so `partnerOf` is the topic itself and `offspringOf` is simply its children.
 */

export const UNNAMED = 'Unnamed'

export const isFamily = (map: Pick<MindMap, 'layout'> | null | undefined): boolean => map?.layout === 'family'
export const isSpouse = (n: MindMapNode | undefined): boolean => n?.relation === 'spouse'

/** The person of the lineage: the topic itself, or the partner when `id` is a spouse. */
export const partnerOf = (nodes: NodeMap, id: string): string => (isSpouse(nodes[id]) ? (nodes[id]!.parentId ?? id) : id)

export const spousesOf = (nodes: NodeMap, id: string): string[] => (nodes[id]?.children ?? []).filter((c) => isSpouse(nodes[c]))
export const offspringOf = (nodes: NodeMap, id: string): string[] => (nodes[id]?.children ?? []).filter((c) => nodes[c] && !isSpouse(nodes[c]))
export const hasOffspring = (nodes: NodeMap, id: string): boolean => (nodes[id]?.children ?? []).some((c) => nodes[c] && !isSpouse(nodes[c]))

/** The spouse a child is attributed to when nothing says otherwise: the only one there is. */
export function onlySpouse(nodes: NodeMap, id: string): string | undefined {
  const s = spousesOf(nodes, id)
  return s.length === 1 ? s[0] : undefined
}

/** The other parent of a child (a spouse of its parent topic), or `null` when unknown. */
export function otherParentOf(nodes: NodeMap, childId: string): string | null {
  const n = nodes[childId]
  if (!n?.parentId || isSpouse(n) || n.coParentId === null) return null
  if (n.coParentId && nodes[n.coParentId]?.parentId === n.parentId) return n.coParentId
  return onlySpouse(nodes, n.parentId) ?? null
}

/* ------------------------------------------------------------------ */
/* Description of a person                                             */
/* ------------------------------------------------------------------ */

const event = (symbol: string, year: number | undefined, place: string | undefined): string | null => {
  const what = [year === undefined ? '' : String(year), place?.trim() ?? ''].filter(Boolean).join(', ')
  return what ? `${symbol} ${what}` : null
}

/** ♂ / ♀, or nothing when the sex is not specified. U+FE0E asks for the plain glyph, not the emoji. */
export const sexSymbol = (p: PersonDetails | undefined): string => (p?.sex === 'male' ? '♂\uFE0E' : p?.sex === 'female' ? '♀\uFE0E' : '')

/** The lines written under a person's name: "née Martin", "° 1923, Lyon", "† 1998, Paris". */
export function personLines(p: PersonDetails | undefined): string[] {
  if (!p) return []
  const maiden = p.maidenName?.trim()
  return [maiden ? `${p.sex === 'male' ? 'né' : 'née'} ${maiden}` : null, event('°', p.birthYear, p.birthPlace), event('†', p.deathYear, p.deathPlace)].filter((l): l is string => !!l)
}

/** One-line label for text formats; for an ordinary topic it is just its text. */
export function personLabel(n: MindMapNode): string {
  const facts = personLines(n.person)
  const sex = sexSymbol(n.person)
  return `${isSpouse(n) ? '⚭ ' : ''}${n.text}${sex ? ` ${sex}` : ''}${facts.length ? ` (${facts.join(' · ')})` : ''}`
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
    // a spouse needs a partner, who is not a spouse: otherwise it is an ordinary person
    if (!parent || isSpouse(parent)) {
      delete n.relation
      continue
    }
    // children belong to the partner
    for (const c of n.children) {
      const child = nodes[c]!
      child.parentId = parent.id
      delete child.relation
      child.coParentId = n.id
      parent.children.push(c)
    }
    n.children = []
  }
  for (const n of Object.values(nodes)) {
    if (n.coParentId === undefined) continue
    const co = n.coParentId === null ? null : nodes[n.coParentId]
    if (!n.parentId || isSpouse(n) || (co !== null && !(co && isSpouse(co) && co.parentId === n.parentId))) delete n.coParentId
  }
}
