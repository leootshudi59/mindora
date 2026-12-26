import type { MindMap, MindMapLayout, ThemeId } from '@/types'
import { buildMap, n, type Spec } from './specBuilder'

/**
 * Reusable starting points. Each template is a plain tree: instantiating it yields a brand new map
 * (fresh ids, current date) that the user owns and can edit freely.
 */
export interface MapTemplate {
  id: string
  name: string
  description: string
  layout: MindMapLayout
  themeId: ThemeId
  root: () => Spec
}

export const templates: MapTemplate[] = [
  {
    id: 'brainstorming',
    name: 'Brainstorming',
    description: 'Frame a problem, collect ideas, pick next steps',
    layout: 'map',
    themeId: 'vivid',
    root: () =>
      n('Brainstorming', [
        n('Problem', [n('What are we solving?'), n('Who is affected?'), n('Why now?')], { icon: '❓' }),
        n('Ideas', [n('Idea 1'), n('Idea 2'), n('Wild idea')], { icon: '💡' }),
        n('Constraints', [n('Time'), n('Budget'), n('Tools')], { icon: '⚠️' }),
        n('Resources', [n('People'), n('Links & references')], { icon: '📎' }),
        n('Next steps', [n('Pick the top 3'), n('Prototype'), n('Share & collect feedback')], { icon: '🚀' }),
      ]),
  },
  {
    id: 'project',
    name: 'Project plan',
    description: 'Goals, scope, timeline, team, risks and budget',
    layout: 'map',
    themeId: 'classic',
    root: () =>
      n('Project name', [
        n('Goals', [n('Objective'), n('Success measures')], { icon: '🎯' }),
        n('Scope', [n('In scope'), n('Out of scope')]),
        n('Timeline', [n('Kick-off'), n('Milestones'), n('Launch')], { icon: '📅' }),
        n('Team', [n('Roles'), n('Responsibilities')], { icon: '🤝' }),
        n('Risks', [n('Risk'), n('Mitigation')], { icon: '⚠️' }),
        n('Budget', [n('Costs'), n('Funding')], { icon: '💼' }),
        n('Deliverables', [n('Deliverable 1'), n('Deliverable 2')]),
      ]),
  },
  {
    id: 'notes',
    name: 'Note-taking',
    description: 'Key ideas, details, questions and a summary',
    layout: 'right',
    themeId: 'forest',
    root: () =>
      n('Topic', [
        n('Key ideas', [n('Main idea'), n('Supporting idea')], { icon: '🧠' }),
        n('Details', [n('Facts & figures'), n('Examples')], { icon: '📝' }),
        n('Questions', [n('What is unclear?'), n('What to look up?')], { icon: '❓' }),
        n('Summary', [n('In one sentence')], { icon: '✅' }),
        n('Action items', [n('To do'), n('To read')], { icon: '📌' }),
      ]),
  },
  {
    id: 'org',
    name: 'Organization chart',
    description: 'Teams and reporting lines, top-down',
    layout: 'org',
    themeId: 'mono',
    root: () =>
      n('CEO', [
        n('Product', [n('Design'), n('Research'), n('Engineering')]),
        n('Operations', [n('Support'), n('Logistics')]),
        n('Growth', [n('Marketing'), n('Sales')]),
        n('Finance', [n('Accounting'), n('Legal')]),
      ]),
  },
  {
    id: 'family',
    name: 'Family tree',
    description: 'Couples, children, dates and places of birth and death',
    layout: 'family',
    themeId: 'classic',
    root: () =>
      n(
        'Grandfather',
        [
          n('Aunt'),
          n('Father', [n('Me'), n('Sister')], { spouses: [n('Mother')] }),
          n('Uncle', [n('Cousin')], { spouses: [n('Aunt by marriage')] }),
        ],
        { spouses: [n('Grandmother')] },
      ),
  },
]

export const getTemplate = (id: string): MapTemplate | undefined => templates.find((t) => t.id === id)

/** Builds a fresh map from a template. */
export function instantiateTemplate(t: MapTemplate, opts: { title?: string; folderId?: string | null } = {}): MindMap {
  const map = buildMap({ title: opts.title?.trim() || t.name, folderId: opts.folderId ?? null, layout: t.layout, themeId: t.themeId, ageMinutes: 0, root: t.root() })
  return { ...map, createdAt: Date.now(), updatedAt: Date.now() }
}
