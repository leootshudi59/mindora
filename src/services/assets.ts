import type { MindMap, MindMapAsset, MindMapNode } from '@/types'
import { remapAssets, usedAssets } from '@/features/editor/model/media'
import { fromDataUrl, toDataUrl, type PortableAssets } from '@/features/media/portable'
import { uid } from '@/utils/id'
import { db } from './db'

/**
 * The images of the topics (IndexedDB store `assets`), shared by maps, copies of maps and saved versions.
 * They are kept out of the map records so that saving a map stays cheap however many photos it has.
 */

/** Id derived from the content: the same picture always gets the same id. */
async function assetId(bytes: ArrayBuffer): Promise<string> {
  const subtle = globalThis.crypto?.subtle // only on secure origins (https, localhost)
  if (!subtle) return uid('img')
  const hash = new Uint8Array(await subtle.digest('SHA-256', bytes))
  return `img_${Array.from(hash.subarray(0, 16), (b) => b.toString(16).padStart(2, '0')).join('')}`
}

/** meta record: images nothing refers to any more → when that was first noticed */
const UNUSED_KEY = 'unusedAssets'
/** An unused image may still come back with undo or paste in an open tab, so it is kept for a while. */
const GRACE_MS = 24 * 3600_000

export async function putAsset(mime: string, bytes: ArrayBuffer): Promise<string> {
  const id = await assetId(bytes)
  await db.transaction('rw', db.assets, db.meta, async () => {
    await db.assets.put({ id, mime, bytes })
    const unused = (await db.meta.get(UNUSED_KEY))?.value as Record<string, number> | undefined
    if (unused?.[id]) {
      delete unused[id]
      await db.meta.put({ key: UNUSED_KEY, value: unused })
    }
  })
  return id
}

export const getAsset = (id: string): Promise<MindMapAsset | undefined> => db.assets.get(id)

/** The images used by some maps, ready to be written in a file. */
export async function portableAssets(sources: Iterable<{ nodes: Record<string, MindMapNode> }>): Promise<PortableAssets> {
  const ids = new Set<string>()
  for (const s of sources) usedAssets(s.nodes, ids)
  const out: PortableAssets = {}
  for (const row of await db.assets.bulkGet([...ids])) if (row) out[row.id] = toDataUrl(row.mime, row.bytes)
  return out
}

/** Images of a file as database rows, and the id each one gets here (ids found in a file are never trusted). */
export async function readPortable(assets: PortableAssets | undefined): Promise<{ rows: MindMapAsset[]; ids: Map<string, string> }> {
  const rows: MindMapAsset[] = []
  const ids = new Map<string, string>()
  for (const [oldId, url] of Object.entries(assets ?? {})) {
    const img = fromDataUrl(url)
    if (!img) continue
    const id = await assetId(img.bytes)
    ids.set(oldId, id)
    rows.push({ id, ...img })
  }
  return { rows, ids }
}

/** Stores the images that came with an imported map and returns the map pointing to them. */
export async function installAssets(map: MindMap, assets: PortableAssets | undefined): Promise<MindMap> {
  const { rows, ids } = await readPortable(assets)
  if (!rows.length) return map
  await db.assets.bulkPut(rows)
  return { ...map, nodes: remapAssets(map.nodes, ids) }
}

/** Images still referenced by a map (trash included) or a saved version. */
async function referenced(): Promise<Set<string>> {
  const used = new Set<string>()
  await db.maps.each((m) => void usedAssets(m.nodes, used))
  await db.revisions.each((r) => void usedAssets(r.snapshot?.nodes, used))
  return used
}

/** Permanently deletes maps and their versions, along with the images only they were using. */
export async function deleteMapsAndAssets(ids: string[]): Promise<void> {
  await db.transaction('rw', db.maps, db.revisions, db.assets, async () => {
    const theirs = new Set<string>()
    for (const m of await db.maps.bulkGet(ids)) usedAssets(m?.nodes, theirs)
    await db.revisions.where('mapId').anyOf(ids).each((r) => void usedAssets(r.snapshot?.nodes, theirs))
    await db.maps.bulkDelete(ids)
    await db.revisions.where('mapId').anyOf(ids).delete()
    if (!theirs.size) return
    const used = await referenced()
    await db.assets.bulkDelete([...theirs].filter((id) => !used.has(id)))
  })
}

/** Frees the images that no map and no version has been using for a day. */
export async function cleanUnusedAssets(now = Date.now()): Promise<void> {
  await db.transaction('rw', db.maps, db.revisions, db.assets, db.meta, async () => {
    const ids = await db.assets.toCollection().primaryKeys()
    if (!ids.length) return
    const used = await referenced()
    const before = ((await db.meta.get(UNUSED_KEY))?.value ?? {}) as Record<string, number>
    const unused: Record<string, number> = {}
    const gone: string[] = []
    for (const id of ids) {
      if (used.has(id)) continue
      const since = before[id] ?? now
      if (now - since > GRACE_MS) gone.push(id)
      else unused[id] = since
    }
    if (gone.length) await db.assets.bulkDelete(gone)
    await db.meta.put({ key: UNUSED_KEY, value: unused })
  })
}
