import { db } from './db'
import { demoFolders, demoMaps } from './demoData'
import { readStoredMap } from '@/features/editor/model/normalize'
import type { MindMap, MindMapFolder, MindMapRevision, Viewport } from '@/types'
import { uid } from '@/utils/id'
import { nodeCount } from '@/utils/tree'

/** Seeds example content once, on the very first launch. */
export async function ensureSeeded(): Promise<void> {
  const seeded = await db.meta.get('seeded')
  if (seeded) return
  await db.transaction('rw', db.maps, db.folders, db.meta, async () => {
    if ((await db.maps.count()) === 0) {
      await db.folders.bulkPut(demoFolders())
      await db.maps.bulkPut(demoMaps())
    }
    await db.meta.put({ key: 'seeded', value: true })
  })
}

const readAll = (rows: unknown[]): MindMap[] => rows.map(readStoredMap).filter((m): m is MindMap => !!m)

export const mapRepository = {
  async all(): Promise<MindMap[]> {
    return readAll(await db.maps.toArray())
  },
  async get(id: string): Promise<MindMap | undefined> {
    const raw = await db.maps.get(id)
    return raw ? (readStoredMap(raw) ?? undefined) : undefined
  },
  async put(map: MindMap): Promise<void> {
    await db.maps.put(map)
  },
  async bulkPut(maps: MindMap[]): Promise<void> {
    await db.maps.bulkPut(maps)
  },
  /** Light write used while panning/zooming: only the stored viewport changes. */
  async setViewport(id: string, viewport: Viewport): Promise<void> {
    await db.maps.update(id, { viewport })
  },
  async remove(ids: string[]): Promise<void> {
    await db.transaction('rw', db.maps, db.revisions, async () => {
      await db.maps.bulkDelete(ids)
      await db.revisions.where('mapId').anyOf(ids).delete()
    })
  },
}

export const folderRepository = {
  async all(): Promise<MindMapFolder[]> {
    return db.folders.toArray()
  },
  async put(folder: MindMapFolder): Promise<void> {
    await db.folders.put(folder)
  },
  async bulkPut(folders: MindMapFolder[]): Promise<void> {
    await db.folders.bulkPut(folders)
  },
  async remove(ids: string[]): Promise<void> {
    await db.folders.bulkDelete(ids)
  },
}

/* ------------------------------------------------------------------ */
/* Revisions (persistent local versions of a map)                      */
/* ------------------------------------------------------------------ */

/** Automatic revisions kept per map; manual ones are never pruned. */
export const MAX_AUTO_REVISIONS = 20

export const revisionRepository = {
  async list(mapId: string): Promise<MindMapRevision[]> {
    const rows = await db.revisions.where('mapId').equals(mapId).toArray()
    return rows.sort((a, b) => b.createdAt - a.createdAt)
  },
  async create(map: MindMap, kind: MindMapRevision['kind'], label: string): Promise<MindMapRevision> {
    const rev: MindMapRevision = {
      id: uid('r'),
      mapId: map.id,
      createdAt: Date.now(),
      label,
      kind,
      nodeCount: nodeCount(map.nodes),
      schemaVersion: map.schemaVersion,
      snapshot: { title: map.title, themeId: map.themeId, layout: map.layout, rootId: map.rootId, nodes: map.nodes, connections: map.connections, boundaries: map.boundaries },
    }
    await db.revisions.put(rev)
    if (kind === 'auto') await revisionRepository.prune(map.id)
    return rev
  },
  async prune(mapId: string): Promise<void> {
    const autos = (await revisionRepository.list(mapId)).filter((r) => r.kind === 'auto')
    const extra = autos.slice(MAX_AUTO_REVISIONS)
    if (extra.length) await db.revisions.bulkDelete(extra.map((r) => r.id))
  },
  async remove(id: string): Promise<void> {
    await db.revisions.delete(id)
  },
  async all(): Promise<MindMapRevision[]> {
    return db.revisions.toArray()
  },
  async bulkPut(rows: MindMapRevision[]): Promise<void> {
    await db.revisions.bulkPut(rows)
  },
}

/** Human-readable reason for a failed write (quota, private mode, blocked database…). */
export function describeStorageError(e: unknown): string {
  const name = e instanceof Error ? e.name : ''
  const msg = e instanceof Error ? e.message : String(e)
  if (name === 'QuotaExceededError' || /quota/i.test(msg)) return 'Your device storage is full. Free some space or export a backup.'
  if (name === 'InvalidStateError' || name === 'SecurityError' || /private|denied|disabled/i.test(msg)) return 'This browser is blocking local storage (private mode?). Your work is kept in memory — export a backup.'
  if (name === 'DatabaseClosedError' || name === 'VersionError') return 'The local database is not available. Reload the page; if it persists export a backup.'
  return 'Could not save to this device. Your work is kept in memory — export a backup.'
}

/** Asks the browser not to evict our data under storage pressure. Best effort. */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (navigator.storage?.persist) return (await navigator.storage.persisted?.()) || (await navigator.storage.persist())
  } catch {
    /* unsupported */
  }
  return false
}

export async function storageEstimate(): Promise<{ usage: number; quota: number } | null> {
  try {
    const e = await navigator.storage?.estimate?.()
    return e ? { usage: e.usage ?? 0, quota: e.quota ?? 0 } : null
  } catch {
    return null
  }
}
