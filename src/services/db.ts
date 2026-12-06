import Dexie, { type EntityTable } from 'dexie'
import type { Folder, MindMap } from '@/types'

interface MetaRow {
  key: string
  value: unknown
}

/** Local-first persistence (IndexedDB). Everything stays on the user's device. */
class MindoraDB extends Dexie {
  maps!: EntityTable<MindMap, 'id'>
  folders!: EntityTable<Folder, 'id'>
  meta!: EntityTable<MetaRow, 'key'>

  constructor() {
    super('mindora')
    this.version(1).stores({
      maps: 'id, folderId, updatedAt, trashedAt, favorite',
      folders: 'id, parentId, trashedAt',
      meta: 'key',
    })
  }
}

export const db = new MindoraDB()
