import { create } from 'zustand'
import type { MindMap, Viewport } from '@/types'
import { describeStorageError, mapRepository, revisionRepository } from '@/services/mapRepository'
import { useUiStore } from './uiStore'

/**
 * Debounced, serialised autosave of the open map to IndexedDB, with a visible status,
 * automatic retries (exponential back-off) and a human-readable error when storage fails.
 * While a save is failing the latest version stays in memory — nothing is lost until the tab closes,
 * and the user is told so and can export a backup.
 */

export type SaveStatus = 'saved' | 'saving' | 'dirty' | 'error'

interface SaveState {
  status: SaveStatus
  error: string | null
  lastSavedAt: number | null
}

export const useSaveStore = create<SaveState>(() => ({ status: 'saved', error: null, lastSavedAt: null }))
const setSave = (s: Partial<SaveState>) => useSaveStore.setState(s)

export const SAVE_DEBOUNCE_MS = 450
const RETRY_BASE_MS = 2000
const RETRY_MAX_MS = 30_000

let pending: MindMap | null = null
let timer: ReturnType<typeof setTimeout> | undefined
let retryTimer: ReturnType<typeof setTimeout> | undefined
let inflight: Promise<void> | null = null
let failures = 0
let viewportProvider: () => Viewport | undefined = () => undefined

/** The editor tells the autosave how to read the current canvas view, so it is stored with the map. */
export function setViewportProvider(fn: () => Viewport | undefined): void {
  viewportProvider = fn
}

/** Records that `map` changed and schedules a save. */
export function markDirty(map: MindMap): void {
  pending = map
  setSave({ status: 'dirty' })
  clearTimeout(timer)
  timer = setTimeout(() => void flushSave(), SAVE_DEBOUNCE_MS)
}

export async function flushSave(): Promise<void> {
  clearTimeout(timer)
  clearTimeout(retryTimer)
  if (inflight) await inflight
  const m = pending
  if (!m) return
  pending = null
  setSave({ status: 'saving' })
  inflight = (async () => {
    try {
      const viewport = viewportProvider()
      await mapRepository.put(viewport ? { ...m, viewport } : m)
      failures = 0
      setSave({ status: pending ? 'dirty' : 'saved', error: null, lastSavedAt: Date.now() })
    } catch (e) {
      pending = pending ?? m // keep the newest version in memory for the retry
      const message = describeStorageError(e)
      const first = failures === 0
      failures++
      setSave({ status: 'error', error: message })
      if (first) useUiStore.getState().toast(message, { duration: 9000 })
      const delay = Math.min(RETRY_MAX_MS, RETRY_BASE_MS * 2 ** (failures - 1))
      retryTimer = setTimeout(() => void flushSave(), delay)
    }
  })()
  await inflight
  inflight = null
}

/** Manual "try again" from the status indicator. */
export async function retrySave(): Promise<void> {
  failures = 0
  await flushSave()
}

/** Forget everything pending (used when switching to another map after it was flushed). */
export function resetSaveState(): void {
  clearTimeout(timer)
  clearTimeout(retryTimer)
  pending = null
  failures = 0
  setSave({ status: 'saved', error: null })
}

export const hasUnsavedChanges = (): boolean => pending !== null || useSaveStore.getState().status === 'error'

/* ------------------------------------------------------------------ */
/* Viewport (light writes while panning / zooming)                     */
/* ------------------------------------------------------------------ */

let vpTimer: ReturnType<typeof setTimeout> | undefined
export function scheduleViewportSave(mapId: string, get: () => Viewport | undefined): void {
  clearTimeout(vpTimer)
  vpTimer = setTimeout(() => {
    const vp = get()
    if (vp && !pending) void mapRepository.setViewport(mapId, vp).catch(() => undefined)
  }, 800)
}

/* ------------------------------------------------------------------ */
/* Automatic local revisions                                           */
/* ------------------------------------------------------------------ */

type Content = Pick<MindMap, 'nodes' | 'connections' | 'boundaries' | 'title' | 'themeId' | 'layout'>
let revisionBase: Content | null = null

const sameContent = (a: Content, b: Content) =>
  a.nodes === b.nodes && a.connections === b.connections && a.boundaries === b.boundaries && a.title === b.title && a.themeId === b.themeId && a.layout === b.layout

/** Marks the current content as already covered by a revision (called when a map is opened). */
export function noteRevisionBase(map: MindMap): void {
  revisionBase = { nodes: map.nodes, connections: map.connections, boundaries: map.boundaries, title: map.title, themeId: map.themeId, layout: map.layout }
}

/** Stores an automatic revision if the map changed since the last one. Never throws. */
export async function snapshotIfChanged(map: MindMap, label = 'Automatic version'): Promise<boolean> {
  if (!revisionBase || sameContent(revisionBase, map)) return false
  try {
    await revisionRepository.create(map, 'auto', label)
    noteRevisionBase(map)
    return true
  } catch {
    return false // revisions are a bonus: never disturb editing
  }
}

export const AUTO_REVISION_INTERVAL_MS = 10 * 60_000

if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', (e) => {
    // only interrupt the user when data really could not be written
    if (useSaveStore.getState().status === 'error') {
      e.preventDefault()
      e.returnValue = ''
    }
  })
  window.addEventListener('pagehide', () => void flushSave())
}
