import { db } from './db'
import { BACKUP_FORMAT, type LibraryBackup } from '@/features/export/importers'
import { SCHEMA_VERSION, type MindMap, type MindMapFolder, type MindMapRevision } from '@/types'
import { readStoredMap } from '@/features/editor/model/normalize'
import { uid } from '@/utils/id'

/** Complete library backup: every map, folder and saved version, as one JSON document. */
export async function buildBackup(opts: { includeRevisions?: boolean } = {}): Promise<LibraryBackup> {
  const [maps, folders, revisions] = await Promise.all([db.maps.toArray(), db.folders.toArray(), opts.includeRevisions === false ? Promise.resolve([]) : db.revisions.toArray()])
  return {
    app: 'mindora',
    format: BACKUP_FORMAT,
    version: SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    maps: maps.map((m) => readStoredMap(m)).filter((m): m is MindMap => !!m),
    folders,
    revisions,
  }
}

export interface RestoreResult {
  maps: number
  folders: number
  revisions: number
}

/**
 * Brings a (validated) backup into the library.
 * - `merge`: nothing existing is touched; items whose ids already exist are added as copies.
 * - `replace`: the library is replaced by the backup, atomically — if anything fails, nothing changes.
 */
export async function applyBackup(b: LibraryBackup, mode: 'merge' | 'replace'): Promise<RestoreResult> {
  return db.transaction('rw', db.maps, db.folders, db.revisions, db.meta, async () => {
    let maps = b.maps
    let folders: MindMapFolder[] = b.folders
    let revisions: MindMapRevision[] = b.revisions
    if (mode === 'replace') {
      await db.maps.clear()
      await db.folders.clear()
      await db.revisions.clear()
    } else {
      const [mapIds, folderIds] = await Promise.all([db.maps.toCollection().primaryKeys(), db.folders.toCollection().primaryKeys()])
      const takenMaps = new Set<string>(mapIds)
      const takenFolders = new Set<string>(folderIds)
      const folderMap = new Map<string, string>()
      for (const f of folders) folderMap.set(f.id, takenFolders.has(f.id) ? uid('f') : f.id)
      folders = folders.map((f) => ({ ...f, id: folderMap.get(f.id)!, parentId: f.parentId ? (folderMap.get(f.parentId) ?? null) : null }))
      const mapMap = new Map<string, string>()
      maps = maps.map((m) => {
        const id = takenMaps.has(m.id) ? uid('m') : m.id
        mapMap.set(m.id, id)
        return { ...m, id, title: id === m.id ? m.title : `${m.title} (restored)`, folderId: m.folderId ? (folderMap.get(m.folderId) ?? null) : null }
      })
      revisions = revisions.filter((r) => mapMap.has(r.mapId)).map((r) => ({ ...r, id: uid('r'), mapId: mapMap.get(r.mapId)! }))
    }
    await db.folders.bulkPut(folders)
    await db.maps.bulkPut(maps)
    await db.revisions.bulkPut(revisions)
    await db.meta.put({ key: 'seeded', value: true }) // a restored library must never be re-seeded with the demo
    return { maps: maps.length, folders: folders.length, revisions: revisions.length }
  })
}
