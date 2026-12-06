import type { Folder, LayoutType, MapNode, MindMap, NodeIcon, NodeStyle, ThemeId } from '@/types'
import { uid } from '@/utils/id'

/** Compact tree notation used to author sample maps. */
interface Spec {
  t: string
  c?: Spec[]
  collapsed?: boolean
  icon?: string
  color?: string
  style?: NodeStyle
  id?: string
}

const n = (t: string, c?: Spec[], extra: Partial<Spec> = {}): Spec => ({ t, c, ...extra })

function build(opts: {
  id?: string
  title: string
  folderId?: string | null
  favorite?: boolean
  trashed?: boolean
  layout?: LayoutType
  themeId?: ThemeId
  ageMinutes: number
  root: Spec
}): MindMap {
  const nodes: Record<string, MapNode> = {}
  const walk = (spec: Spec, parentId: string | null): string => {
    const id = spec.id ?? uid('n')
    const icon: NodeIcon | undefined = spec.icon ? { kind: 'emoji', value: spec.icon } : undefined
    const node: MapNode = { id, parentId, text: spec.t, children: [] }
    if (spec.collapsed) node.collapsed = true
    if (spec.color) node.branchColor = spec.color
    if (spec.style) node.style = spec.style
    if (icon) node.icon = icon
    nodes[id] = node
    node.children = (spec.c ?? []).map((child) => walk(child, id))
    return id
  }
  const rootId = walk(opts.root, null)
  const updatedAt = Date.now() - opts.ageMinutes * 60_000
  return {
    id: opts.id ?? uid('m'),
    title: opts.title,
    folderId: opts.folderId ?? null,
    favorite: opts.favorite ?? false,
    trashedAt: opts.trashed ? updatedAt : null,
    createdAt: updatedAt - 3 * 86_400_000,
    updatedAt,
    themeId: opts.themeId ?? 'classic',
    layout: opts.layout ?? 'map',
    rootId,
    nodes,
  }
}

export const DEMO_MAP_ID = 'demo-product-launch'
const F_WORK = 'folder-work'
const F_PERSONAL = 'folder-personal'
const F_WORK_Q1 = 'folder-work-q1'

export function demoFolders(): Folder[] {
  const now = Date.now()
  return [
    { id: F_WORK, name: 'Work', parentId: null, createdAt: now - 20 * 86_400_000, trashedAt: null },
    { id: F_PERSONAL, name: 'Personal', parentId: null, createdAt: now - 18 * 86_400_000, trashedAt: null },
    { id: F_WORK_Q1, name: 'Q1 planning', parentId: F_WORK, createdAt: now - 6 * 86_400_000, trashedAt: null },
  ]
}

export function demoMaps(): MindMap[] {
  const demo = build({
    id: DEMO_MAP_ID,
    title: 'Product launch',
    favorite: true,
    ageMinutes: 12,
    root: n('Product launch', [
      n('Research', [
        n('Market analysis', [
          n('Competitors', [n('Pricing'), n('Features'), n('Positioning')]),
          n('Trends'),
          n('Segments'),
        ]),
        n('User interviews', [n('Script'), n('Panel of 12 users'), n('Key findings')]),
        n('Surveys', [n('Questionnaire'), n('Distribution'), n('Analysis'), n('Report')], { collapsed: true }),
      ]),
      n('Product', [
        n('MVP scope', [
          n('Must have', [n('Offline mode'), n('Sync'), n('Export')]),
          n('Nice to have', [n('Templates'), n('Themes')]),
        ]),
        n('Design', [n('Wireframes'), n('Visual identity'), n('Prototype')]),
        n('Roadmap', [n('Q1'), n('Q2'), n('Q3')], { collapsed: true }),
      ]),
      n('Marketing', [
        n('Brand story'),
        n('Channels', [
          n('Newsletter'),
          n('Social media', [n('Instagram'), n('LinkedIn')]),
          n('Events'),
        ]),
        n('Launch campaign', undefined, { icon: '📣' }),
      ]),
      n('Team', [
        n('Roles'),
        n('Rituals', [n('Daily stand-up'), n('Weekly demo')]),
        n('Hiring', [n('Designer'), n('Support')]),
      ]),
      n('Budget', [
        n('Development', [n('Salaries'), n('Tools')]),
        n('Marketing spend'),
        n('Contingency', undefined, { icon: '🛟' }),
      ]),
      n('Timeline', [
        n('Kick-off'),
        n('Beta release', [n('Invite 50 testers'), n('Collect feedback')]),
        n('Public launch', undefined, { icon: '🎉' }),
      ], { collapsed: false }),
    ], { icon: '🚀' }),
  })

  const weekly = build({
    title: 'Weekly planning',
    layout: 'right',
    folderId: F_WORK,
    ageMinutes: 95,
    root: n('Week 49', [
      n('Monday', [n('Team sync'), n('Plan sprint')]),
      n('Tuesday', [n('Design review'), n('Write specs')]),
      n('Wednesday', [n('User interviews'), n('Synthesis')]),
      n('Thursday', [n('Ship v0.3'), n('Retro')]),
      n('Friday', [n('Demo'), n('Cleanup')]),
    ]),
  })

  const book = build({
    title: 'Book notes — Deep Work',
    folderId: F_PERSONAL,
    themeId: 'forest',
    favorite: true,
    ageMinutes: 60 * 26,
    root: n('Deep Work', [
      n('The idea', [n('Focus is a skill'), n('Shallow work is the enemy')]),
      n('Four rules', [n('Work deeply'), n('Embrace boredom'), n('Quit social media'), n('Drain the shallows')]),
      n('Rituals', [n('Fixed schedule'), n('Shutdown routine')]),
      n('Quotes', [n('"Clarity about what matters provides clarity about what does not."')]),
    ]),
  })

  const trip = build({
    title: 'Trip to Lisbon',
    folderId: F_PERSONAL,
    themeId: 'ocean',
    ageMinutes: 60 * 24 * 4,
    root: n('Lisbon', [
      n('Neighbourhoods', [n('Alfama'), n('Bairro Alto'), n('Belém')]),
      n('Food', [n('Pastéis de nata'), n('Bifanas'), n('Ginjinha')]),
      n('Getting around', [n('Tram 28'), n('Metro'), n('Walking')]),
      n('Day trips', [n('Sintra'), n('Cascais')]),
    ], { icon: '🌊' }),
  })

  const brainstorm = build({
    title: 'App name brainstorm',
    folderId: F_WORK_Q1,
    themeId: 'sunset',
    ageMinutes: 60 * 24 * 9,
    root: n('Names', [
      n('Short & punchy', [n('Nodo'), n('Brio')]),
      n('Metaphors', [n('Canopy'), n('Atlas'), n('Loom')]),
      n('Invented', [n('Mindora'), n('Ideaform')]),
    ]),
  })

  const orgChart = build({
    title: 'Org structure',
    layout: 'org',
    themeId: 'mono',
    folderId: F_WORK,
    ageMinutes: 60 * 24 * 14,
    root: n('CEO', [
      n('Product', [n('Design'), n('Engineering')]),
      n('Growth', [n('Marketing'), n('Sales')]),
      n('Operations', [n('Finance'), n('People')]),
    ]),
  })

  const blank = build({
    title: 'Untitled mind map',
    ageMinutes: 60 * 24 * 21,
    root: n('Central topic'),
  })

  const old = build({
    title: 'Archived ideas',
    trashed: true,
    ageMinutes: 60 * 24 * 2,
    root: n('Old ideas', [n('Podcast'), n('Newsletter'), n('Side project')]),
  })

  return [demo, weekly, book, trip, brainstorm, orgChart, blank, old]
}
