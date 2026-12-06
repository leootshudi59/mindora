export type LayoutType = 'map' | 'right' | 'left' | 'org'

export type NodeShape = 'rounded' | 'pill' | 'rectangle' | 'line' | 'none'

export interface NodeStyle {
  shape?: NodeShape
  /** Fill colour (hex). */
  fill?: string
  /** Text colour (hex). */
  color?: string
  /** Border / underline colour (hex). */
  border?: string
  fontSize?: number
  bold?: boolean
  italic?: boolean
}

export interface NodeIcon {
  kind: 'emoji' | 'lucide'
  /** emoji character or lucide icon name */
  value: string
}

export interface MapNode {
  id: string
  parentId: string | null
  text: string
  /** Ordered child ids. */
  children: string[]
  collapsed?: boolean
  /** Side of the root a first-level node lives on (Map layout only). */
  side?: 'left' | 'right'
  /** Colour override for the whole branch (inherited by descendants). */
  branchColor?: string
  style?: NodeStyle
  icon?: NodeIcon
}

export type ThemeId = 'classic' | 'vivid' | 'ocean' | 'forest' | 'sunset' | 'mono' | 'night'

export interface MindMap {
  id: string
  title: string
  folderId: string | null
  favorite: boolean
  /** Epoch ms when moved to the trash, null otherwise. */
  trashedAt: number | null
  createdAt: number
  updatedAt: number
  themeId: ThemeId
  layout: LayoutType
  rootId: string
  nodes: Record<string, MapNode>
}

export interface Folder {
  id: string
  name: string
  parentId: string | null
  createdAt: number
  trashedAt: number | null
}

export type ViewMode = 'map' | 'outline'
