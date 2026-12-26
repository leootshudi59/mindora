import Dexie, { type EntityTable } from 'dexie'
import type { MindMap, MindMapAsset, MindMapFolder, MindMapRevision } from '@/types'
import { readStoredMap } from '@/features/editor/model/normalize'

interface MetaRow {
  key: string
  value: unknown
}

/**
 * Local-first persistence (IndexedDB). Everything stays on the user's device.
 *
 * Versions of the *database schema* (object stores / indexes):
 *  1 — maps, folders, meta                         (step 1)
 *  2 — + revisions; maps are migrated to data-format 2 (connections, boundaries, order, layout mode)
 *  3 — + assets (the images of the topics)
 *
 * The *data format* of a map is versioned separately (`MindMap.schemaVersion`) and migrated by
 * `features/editor/model/normalize.ts`, both here (when the database is upgraded) and whenever a record
 * of an older format is read.
 */
class MindoraDB extends Dexie {
  maps!: EntityTable<MindMap, 'id'>
  folders!: EntityTable<MindMapFolder, 'id'>
  meta!: EntityTable<MetaRow, 'key'>
  revisions!: EntityTable<MindMapRevision, 'id'>
  assets!: EntityTable<MindMapAsset, 'id'>

  constructor(name = 'mindora') {
    super(name)
    this.version(1).stores({
      maps: 'id, folderId, updatedAt, trashedAt, favorite',
      folders: 'id, parentId, trashedAt',
      meta: 'key',
    })
    this.version(2)
      .stores({
        maps: 'id, folderId, updatedAt, trashedAt, favorite',
        folders: 'id, parentId, trashedAt',
        meta: 'key',
        revisions: 'id, mapId, createdAt, [mapId+createdAt]',
      })
      .upgrade(async (tx) => {
        const maps = tx.table('maps')
        const all = await maps.toArray()
        const migrated: MindMap[] = []
        for (const raw of all) {
          const m = readStoredMap(raw)
          if (m) migrated.push(m) // an unreadable record is left untouched rather than destroyed
        }
        if (migrated.length) await maps.bulkPut(migrated)
      })
    this.version(3).stores({ assets: 'id' })
  }
}

export const db = new MindoraDB()

/** For tests: a throw-away database. */
export const createTestDb = (name: string) => new MindoraDB(name)
