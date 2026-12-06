import type { ThemeId } from '@/types'
import { branchPalette } from '@/styles/tokens'

export interface Theme {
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

export const themes: Theme[] = [
  { id: 'classic', name: 'Classic', canvas: '#f7f7fc', palette: branchPalette, rootFill: '#1f1e30', rootText: '#ffffff', subText: '#1f1e30' },
  { id: 'vivid', name: 'Vivid', canvas: '#ffffff', palette: ['#1a40ff', '#ea3ebf', '#f7610a', '#2ecf00', '#8427ee', '#00adff'], rootFill: '#1a40ff', rootText: '#ffffff', subText: '#1f1e30' },
  { id: 'ocean', name: 'Ocean', canvas: '#f0f7ff', palette: ['#0079d0', '#00adff', '#00a5a5', '#2e2eee', '#4d88ff', '#38b2b2'], rootFill: '#0b3a6b', rootText: '#ffffff', subText: '#0b3a6b' },
  { id: 'forest', name: 'Forest', canvas: '#f5faf2', palette: ['#2d8a3e', '#6bbf3a', '#a3a82a', '#c98a1b', '#00a5a5', '#7a5c3a'], rootFill: '#1e4d2b', rootText: '#ffffff', subText: '#1e3a28' },
  { id: 'sunset', name: 'Sunset', canvas: '#fff7f1', palette: ['#f7610a', '#e0243b', '#ea3ebf', '#f19d00', '#8427ee', '#c2410c'], rootFill: '#5b1a2d', rootText: '#ffffff', subText: '#3b1220' },
  { id: 'mono', name: 'Monochrome', canvas: '#ffffff', palette: ['#1f1e30', '#5e5e77', '#8686a7', '#3d3c52', '#6f6f8c'], rootFill: '#1f1e30', rootText: '#ffffff', subText: '#1f1e30' },
  { id: 'night', name: 'Night', canvas: '#1b1a2b', palette: ['#b388ff', '#4cc9ff', '#5ee05a', '#ffc247', '#ff8a4c', '#ff7ad9'], rootFill: '#ffffff', rootText: '#1f1e30', subText: '#e9e9f6', dark: true },
]

export function getTheme(id: ThemeId): Theme {
  return themes.find((t) => t.id === id) ?? themes[0]!
}
