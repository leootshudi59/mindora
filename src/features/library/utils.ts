import type { Folder, MindMap } from '@/types'
import type { LibrarySort } from '@/store/uiStore'

export function sortMaps(maps: MindMap[], sort: LibrarySort): MindMap[] {
  const out = [...maps]
  if (sort === 'name') out.sort((a, b) => a.title.localeCompare(b.title, 'en', { sensitivity: 'base' }))
  else if (sort === 'created') out.sort((a, b) => b.createdAt - a.createdAt)
  else out.sort((a, b) => b.updatedAt - a.updatedAt)
  return out
}

export function sortFolders(folders: Folder[]): Folder[] {
  return [...folders].sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }))
}

/** "Work / Q1 planning" style path of a folder, or "Mind maps" for the root. */
export function folderPath(folders: Folder[], id: string | null): string {
  if (!id) return 'Mind maps'
  const parts: string[] = []
  let cur = folders.find((f) => f.id === id)
  while (cur) {
    parts.unshift(cur.name)
    cur = cur.parentId ? folders.find((f) => f.id === cur!.parentId) : undefined
  }
  return parts.join(' / ') || 'Mind maps'
}

export function folderChain(folders: Folder[], id: string | null): Folder[] {
  const out: Folder[] = []
  let cur = id ? folders.find((f) => f.id === id) : undefined
  while (cur) {
    out.unshift(cur)
    cur = cur.parentId ? folders.find((f) => f.id === cur!.parentId) : undefined
  }
  return out
}

export type DateBucket = 'Today' | 'Yesterday' | 'Previous 7 days' | 'Earlier'

export function bucketOf(ts: number, now = Date.now()): DateBucket {
  const startOfToday = new Date(now)
  startOfToday.setHours(0, 0, 0, 0)
  const day = 86_400_000
  if (ts >= startOfToday.getTime()) return 'Today'
  if (ts >= startOfToday.getTime() - day) return 'Yesterday'
  if (ts >= startOfToday.getTime() - 7 * day) return 'Previous 7 days'
  return 'Earlier'
}

export interface FlatFolder {
  folder: Folder
  depth: number
}

/** Depth-first flat list of live (non-trashed) folders, alphabetical per level. */
export function flattenFolders(folders: Folder[]): FlatFolder[] {
  const live = folders.filter((f) => !f.trashedAt)
  const out: FlatFolder[] = []
  const walk = (parentId: string | null, depth: number) => {
    for (const f of sortFolders(live.filter((x) => x.parentId === parentId))) {
      out.push({ folder: f, depth })
      walk(f.id, depth + 1)
    }
  }
  walk(null, 0)
  return out
}
