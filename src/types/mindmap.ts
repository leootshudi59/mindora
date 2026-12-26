/**
 * Mindora data model — schema version 2.
 *
 * Everything persisted in IndexedDB, exported to JSON or restored from a backup follows these types.
 * The model is versioned (`schemaVersion`) and extensible: unknown properties survive a round trip
 * (see `ext`). Images are referenced by the topics (`media`) and stored apart (`MindMapAsset`).
 */

export const SCHEMA_VERSION = 2

/* ------------------------------------------------------------------ */
/* Geometry & view                                                     */
/* ------------------------------------------------------------------ */

export interface Point {
  x: number
  y: number
}

/**
 * The part of the infinite canvas that was last shown.
 * `x` / `y` are the **world** coordinates at the centre of the canvas, so the view is restored
 * correctly whatever the window size is. `zoom` is the scale factor (1 = 100 %).
 */
export interface Viewport {
  x: number
  y: number
  zoom: number
}

/* ------------------------------------------------------------------ */
/* Layout & themes                                                     */
/* ------------------------------------------------------------------ */

/**
 * - `map`    — Mind Map: branches balanced on both sides of the central topic
 * - `right`  — Right-aligned map
 * - `left`   — Left-aligned map
 * - `org`    — Organization chart (top-down)
 * - `list`   — Indented list
 * - `manual` — Manual layout: topics keep the position they were dragged to
 * - `family` — Family tree: generations top-down, couples side by side. Unlike the others it is a *project
 *              type* chosen at creation (its topics are people), so it cannot be switched to or from.
 */
export type MindMapLayout = 'map' | 'right' | 'left' | 'org' | 'list' | 'manual' | 'family'
/** @deprecated step-1 name, kept as an alias. */
export type LayoutType = MindMapLayout

/** Layouts that can be applied to a single branch (a branch always grows from its own topic). */
export type BranchLayout = Exclude<MindMapLayout, 'map' | 'manual' | 'family'>

export type ThemeId = 'classic' | 'vivid' | 'ocean' | 'forest' | 'sunset' | 'mono' | 'night'

export interface MindMapTheme {
  id: ThemeId
  name: string
  canvas: string
  /** Colours assigned to first-level branches, in order. */
  palette: readonly string[]
  rootFill: string
  rootText: string
  /** Text colour of unfilled (line) topics. */
  subText: string
  dark?: boolean
}

/* ------------------------------------------------------------------ */
/* Styles                                                              */
/* ------------------------------------------------------------------ */

export type NodeShape = 'rounded' | 'pill' | 'rectangle' | 'line' | 'none'
export type LineShape = 'curve' | 'straight' | 'elbow'
export type DashStyle = 'solid' | 'dashed' | 'dotted'

/** Style of the branch that links a topic to its parent. */
export interface BranchLineStyle {
  /** Overrides the colour of this single connection (use `branchColor` to recolour a whole branch). */
  color?: string
  /** Stroke width at the thin end, in px. */
  width?: number
  shape?: LineShape
  dash?: DashStyle
}

export interface NodeStyle {
  shape?: NodeShape
  /** Fill colour (hex). */
  fill?: string
  /** Text colour (hex). */
  color?: string
  /** Border / underline colour (hex). */
  border?: string
  borderWidth?: number
  fontSize?: number
  bold?: boolean
  italic?: boolean
  line?: BranchLineStyle
}

export interface NodeIcon {
  kind: 'emoji' | 'lucide'
  /** emoji character or lucide icon name */
  value: string
}

/** An image shown in a topic. The picture itself is a `MindMapAsset`, stored next to the maps. */
export interface NodeMedia {
  assetId: string
  /** Description, for screen readers, search and text exports. */
  alt?: string
  /** Displayed size, in map units. */
  width?: number
  height?: number
}

/** The bytes of an image. The id comes from the content, so the same picture is stored once however often it is used. */
export interface MindMapAsset {
  id: string
  mime: string
  bytes: ArrayBuffer
}

/* ------------------------------------------------------------------ */
/* Nodes, connections, boundaries                                      */
/* ------------------------------------------------------------------ */

/** Facts about a person of a family tree (the name is the text of the topic). Everything is optional. */
export interface PersonDetails {
  /** Absent = not specified. */
  sex?: 'male' | 'female'
  /** Birth name of a married person — shown as "née …" ("né …" for a man). */
  maidenName?: string
  birthYear?: number
  birthPlace?: string
  deathYear?: number
  deathPlace?: string
  /** The person who draws the tree. At most one per map. */
  isMe?: true
}

/** The end of a union while both were alive: a divorce for a married couple, a separation otherwise. */
export interface UnionEnd {
  /** As written by the user, like the date of a marriage. */
  date?: string
}

/** The marriage of a couple. Its presence is what says "married"; both facts are optional. */
export interface Marriage {
  /** As written by the user: "1998", "12 June 1998", "about 1850"… */
  date?: string
  place?: string
}

export type NodeSide = 'left' | 'right'
export type NodeLayoutMode = 'auto' | 'manual'

export interface MindMapNode {
  id: string
  /** `null` for the central topic and for floating topics. */
  parentId: string | null
  /**
   * Position among siblings (0-based). For the central topic it is 0; floating topics follow it.
   * `children` is the ordered source of truth — `order` mirrors it and is rewritten by every operation.
   */
  order: number
  text: string
  /** Ordered child ids. */
  children: string[]
  collapsed?: boolean
  /** Side of the parent a first-level topic is attached to (Map layout). Absent = balanced automatically. */
  side?: NodeSide
  /** `auto`: placed by the layout engine. `manual`: placed at `position`. */
  layoutMode: NodeLayoutMode
  /** World position of the top-left corner, honoured when `layoutMode` is `manual` (and always kept). */
  position?: Point
  /** Layout applied to the descendants of this topic (branch-level override of the map layout). */
  layout?: BranchLayout
  /** Colour override for the whole branch (inherited by descendants). */
  branchColor?: string
  style?: NodeStyle
  icon?: NodeIcon
  notes?: string
  /** Hyperlink (http, https or mailto only). */
  link?: string
  /** Family tree: facts about the person. */
  person?: PersonDetails
  /**
   * Family tree: how this person relates to its parent topic, when it is not its child.
   * - `spouse`: drawn beside it. The children of the couple hang from the partner; a spouse only has the spouses
   *   and the children of its *other* unions (their `coParentId` is then a spouse of the spouse, or `null`).
   * - `parent`: drawn above it. Only on a spouse or on another `parent`, whose family comes from outside the main line.
   */
  relation?: 'spouse' | 'parent'
  /**
   * Family tree: the other parent of a child — the id of a spouse of its parent topic.
   * `null` = explicitly unknown; absent = the only spouse, if there is exactly one.
   */
  coParentId?: string | null
  /** Family tree, on a `spouse` only: its marriage with the person it is attached to. Absent = a couple, not married. */
  marriage?: Marriage
  /** Family tree, on a `spouse` only: the couple is divorced (or separated, when it was not married). */
  ended?: UnionEnd
  /** Image of the topic (the first entry; a list so that several could be supported one day). */
  media?: NodeMedia[]
  /** Free-form data owned by future versions / plug-ins; preserved by import, export and migration. */
  ext?: Record<string, unknown>
}
/** @deprecated step-1 name, kept as an alias. */
export type MapNode = MindMapNode

export type ConnectionArrow = 'none' | 'end' | 'both'

export interface ConnectionStyle {
  color?: string
  width?: number
  dash?: DashStyle
  arrow?: ConnectionArrow
}

/** A cross-link between two topics, independent of the parent/child hierarchy. */
export interface MindMapConnection {
  id: string
  fromId: string
  toId: string
  label?: string
  style?: ConnectionStyle
  /** Offset of the curve's control point from the midpoint of the two topics (world px). */
  bend?: Point
}

/** A frame drawn around one or several branches (each id plus all its visible descendants). */
export interface MindMapBoundary {
  id: string
  nodeIds: string[]
  label?: string
  color?: string
}

/* ------------------------------------------------------------------ */
/* Maps, folders, revisions                                            */
/* ------------------------------------------------------------------ */

export interface MindMap {
  schemaVersion: number
  id: string
  title: string
  folderId: string | null
  favorite: boolean
  /** Epoch ms when moved to the trash, null otherwise. */
  trashedAt: number | null
  createdAt: number
  updatedAt: number
  themeId: ThemeId
  layout: MindMapLayout
  /** The central topic: root of the hierarchy. */
  rootId: string
  nodes: Record<string, MindMapNode>
  connections: MindMapConnection[]
  boundaries: MindMapBoundary[]
  /** Last view of the canvas, restored when the map is reopened. */
  viewport?: Viewport
  ext?: Record<string, unknown>
}

export interface MindMapFolder {
  id: string
  name: string
  parentId: string | null
  createdAt: number
  trashedAt: number | null
}
/** @deprecated step-1 name, kept as an alias. */
export type Folder = MindMapFolder

/** The part of a map that is versioned (history, revisions). Library fields are not. */
export type MindMapContent = Pick<MindMap, 'title' | 'themeId' | 'layout' | 'rootId' | 'nodes' | 'connections' | 'boundaries'>

/** A persistent, restorable version of a map, stored locally. */
export interface MindMapRevision {
  id: string
  mapId: string
  createdAt: number
  label: string
  /** `auto` revisions are pruned automatically, `manual` ones are kept until deleted. */
  kind: 'auto' | 'manual'
  nodeCount: number
  schemaVersion: number
  snapshot: MindMapContent
}

export type ViewMode = 'map' | 'outline'
