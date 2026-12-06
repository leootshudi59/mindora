import { beforeEach, describe, expect, it } from 'vitest'
import { db } from './db'
import { applyBackup, buildBackup } from './backup'
import { mapRepository, folderRepository, revisionRepository, ensureSeeded } from './mapRepository'
import { createEmptyMap, cloneMap } from '@/utils/tree'
import { parseBackupObject } from '@/features/export/importers'

beforeEach(async () => {
  await db.maps.clear()
  await db.folders.clear()
  await db.revisions.clear()
  await db.meta.clear()
})

describe('library backup & restore', () => {
  it('seeds the demo library once and never again', async () => {
    await ensureSeeded()
    const n = await db.maps.count()
    expect(n).toBeGreaterThan(3)
    await db.maps.clear()
    await ensureSeeded()
    expect(await db.maps.count()).toBe(0) // not re-seeded
  })

  it('backs up everything and restores it into an empty library', async () => {
    await ensureSeeded()
    const a = createEmptyMap({ title: 'Mine' })
    await mapRepository.put(a)
    await revisionRepository.create(a, 'manual', 'v1')
    const backup = await buildBackup()
    expect(backup.maps.length).toBe((await db.maps.count()))
    expect(backup.revisions).toHaveLength(1)

    // survives a real JSON round trip + validation
    const parsed = parseBackupObject(JSON.parse(JSON.stringify(backup)))
    expect(parsed.kind).toBe('backup')
    if (parsed.kind !== 'backup') return

    await db.maps.clear()
    await db.folders.clear()
    await db.revisions.clear()
    const res = await applyBackup(parsed.backup, 'replace')
    expect(res.maps).toBe(backup.maps.length)
    expect(await db.folders.count()).toBe(backup.folders.length)
    expect((await mapRepository.get(a.id))!.title).toBe('Mine')
    expect(await revisionRepository.list(a.id)).toHaveLength(1)
  })

  it('merge keeps existing data and adds colliding items as copies', async () => {
    await ensureSeeded()
    const before = await db.maps.count()
    const backup = await buildBackup()
    const res = await applyBackup(backup, 'merge')
    expect(await db.maps.count()).toBe(before * 2)
    expect(res.maps).toBe(before)
    const titles = (await db.maps.toArray()).map((m) => m.title)
    expect(titles.filter((t) => t.endsWith('(restored)')).length).toBe(before)
    // folder structure stays consistent: every folderId points to an existing folder
    const folderIds = new Set((await db.folders.toArray()).map((f) => f.id))
    for (const m of await db.maps.toArray()) if (m.folderId) expect(folderIds.has(m.folderId)).toBe(true)
    for (const f of await db.folders.toArray()) if (f.parentId) expect(folderIds.has(f.parentId)).toBe(true)
  })

  it('replace is atomic: a failing restore leaves the library untouched', async () => {
    const keep = createEmptyMap({ title: 'Keep me' })
    await mapRepository.put(keep)
    const backup = await buildBackup()
    // a map whose key cannot be stored makes bulkPut fail mid-transaction
    const bad = { ...cloneMap(keep), id: undefined as unknown as string }
    await expect(applyBackup({ ...backup, maps: [bad] }, 'replace')).rejects.toBeTruthy()
    expect((await mapRepository.get(keep.id))?.title).toBe('Keep me')
    await folderRepository.all()
  })

  it('creates dozens of maps without any limit', async () => {
    const maps = Array.from({ length: 120 }, (_, i) => createEmptyMap({ title: `Map ${i}` }))
    await mapRepository.bulkPut(maps)
    expect(await db.maps.count()).toBe(120)
    expect((await mapRepository.all()).length).toBe(120)
  })
})
