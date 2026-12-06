import Dexie from 'dexie'
import { describe, expect, it } from 'vitest'
import { createTestDb } from './db'
import { describeStorageError } from './mapRepository'
import { readStoredMap, checkInvariants } from '@/features/editor/model/normalize'
import { SCHEMA_VERSION } from '@/types'

const v1Map = {
  id: 'old',
  title: 'From step 1',
  folderId: null,
  favorite: true,
  trashedAt: null,
  createdAt: 1,
  updatedAt: 2,
  themeId: 'forest',
  layout: 'left',
  rootId: 'r',
  nodes: {
    r: { id: 'r', parentId: null, text: 'Root', children: ['a', 'b'] },
    a: { id: 'a', parentId: 'r', text: 'A', children: [] },
    b: { id: 'b', parentId: 'r', text: 'B', children: [], collapsed: true, style: { fill: '#ff00ff' } },
  },
}

describe('IndexedDB persistence', () => {
  it('migrates step-1 databases when they are opened, without losing anything', async () => {
    const name = `migration-${Math.random()}`
    const old = new Dexie(name)
    old.version(1).stores({ maps: 'id, folderId, updatedAt, trashedAt, favorite', folders: 'id, parentId, trashedAt', meta: 'key' })
    await old.table('maps').put(v1Map)
    await old.table('folders').put({ id: 'f1', name: 'Work', parentId: null, createdAt: 1, trashedAt: null })
    old.close()

    const db = createTestDb(name)
    await db.open()
    const m = await db.maps.get('old')
    expect(m).toBeDefined()
    expect(m!.schemaVersion).toBe(SCHEMA_VERSION)
    expect(m!.title).toBe('From step 1')
    expect(m!.layout).toBe('left')
    expect(m!.nodes.b).toMatchObject({ collapsed: true, style: { fill: '#ff00ff' }, order: 1, layoutMode: 'auto' })
    expect(m!.connections).toEqual([])
    expect(checkInvariants(m!)).toEqual([])
    expect(await db.folders.get('f1')).toBeDefined()
    expect(await db.revisions.count()).toBe(0) // the new store exists
    db.close()
  })

  it('reads older records lazily too (e.g. restored from a backup)', () => {
    const m = readStoredMap(v1Map)!
    expect(m.schemaVersion).toBe(SCHEMA_VERSION)
    expect(m.nodes.a!.order).toBe(0)
  })

  it('stores and returns maps and revisions', async () => {
    const db = createTestDb(`rw-${Math.random()}`)
    await db.open()
    const m = readStoredMap(v1Map)!
    await db.maps.put(m)
    await db.revisions.bulkPut([
      { id: 'r1', mapId: m.id, createdAt: 1, label: 'a', kind: 'auto', nodeCount: 3, schemaVersion: SCHEMA_VERSION, snapshot: { title: m.title, themeId: m.themeId, layout: m.layout, rootId: m.rootId, nodes: m.nodes, connections: [], boundaries: [] } },
      { id: 'r2', mapId: m.id, createdAt: 2, label: 'b', kind: 'manual', nodeCount: 3, schemaVersion: SCHEMA_VERSION, snapshot: { title: m.title, themeId: m.themeId, layout: m.layout, rootId: m.rootId, nodes: m.nodes, connections: [], boundaries: [] } },
    ])
    const list = await db.revisions.where('mapId').equals(m.id).toArray()
    expect(list).toHaveLength(2)
    db.close()
  })

  it('explains storage failures in plain language', () => {
    const quota = Object.assign(new Error('The quota has been exceeded.'), { name: 'QuotaExceededError' })
    expect(describeStorageError(quota)).toMatch(/storage is full/i)
    expect(describeStorageError(new Error('boom'))).toMatch(/Could not save/)
    expect(describeStorageError(Object.assign(new Error('x'), { name: 'SecurityError' }))).toMatch(/blocking local storage/)
  })
})
