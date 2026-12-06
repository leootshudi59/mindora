import { db } from './db'
import { demoFolders, demoMaps } from './demoData'
import type { Folder, MindMap } from '@/types'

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

export const mapRepository = {
  async all(): Promise<MindMap[]> {
    return db.maps.toArray()
  },
  async get(id: string): Promise<MindMap | undefined> {
    return db.maps.get(id)
  },
  async put(map: MindMap): Promise<void> {
    await db.maps.put(map)
  },
  async bulkPut(maps: MindMap[]): Promise<void> {
    await db.maps.bulkPut(maps)
  },
  async remove(ids: string[]): Promise<void> {
    await db.maps.bulkDelete(ids)
  },
}

export const folderRepository = {
  async all(): Promise<Folder[]> {
    return db.folders.toArray()
  },
  async put(folder: Folder): Promise<void> {
    await db.folders.put(folder)
  },
  async bulkPut(folders: Folder[]): Promise<void> {
    await db.folders.bulkPut(folders)
  },
  async remove(ids: string[]): Promise<void> {
    await db.folders.bulkDelete(ids)
  },
}
