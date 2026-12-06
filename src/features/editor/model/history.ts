/**
 * Undo / redo timeline.
 *
 * Snapshots are plain immutable values (the editor keeps structural sharing, so a snapshot costs a few
 * pointers). Continuous interactions — typing, nudging, stepping a font size, colour dragging — pass a
 * `key`: consecutive changes with the same key made within `mergeWindow` ms replace the latest entry
 * instead of piling up hundreds of steps.
 */

export interface HistoryEntry<S> {
  label: string
  /** When the entry was created. */
  at: number
  /** When it was last updated (merged). */
  touchedAt: number
  key?: string
  snap: S
}

export interface History<S> {
  entries: Array<HistoryEntry<S>>
  cursor: number
}

export interface PushOptions {
  /** Entries with the same key merge while they are closer than `mergeWindow` ms. */
  key?: string
  now?: number
  mergeWindow?: number
  limit?: number
}

export const DEFAULT_MERGE_WINDOW = 1200
export const DEFAULT_HISTORY_LIMIT = 200

export function createHistory<S>(snap: S, label = 'Opened map', now = Date.now()): History<S> {
  return { entries: [{ label, at: now, touchedAt: now, snap }], cursor: 0 }
}

export function pushEntry<S>(h: History<S>, label: string, snap: S, opts: PushOptions = {}): History<S> {
  const now = opts.now ?? Date.now()
  const window = opts.mergeWindow ?? DEFAULT_MERGE_WINDOW
  const limit = opts.limit ?? DEFAULT_HISTORY_LIMIT
  const top = h.entries[h.cursor]
  const atTip = h.cursor === h.entries.length - 1
  // keep merging into the same entry while the user keeps doing the same thing
  if (opts.key && top && atTip && h.cursor > 0 && top.key === opts.key && now - top.touchedAt <= window) {
    const entries = h.entries.slice()
    entries[h.cursor] = { ...top, snap, touchedAt: now }
    return { entries, cursor: h.cursor }
  }
  let entries = [...h.entries.slice(0, h.cursor + 1), { label, at: now, touchedAt: now, key: opts.key, snap }]
  if (entries.length > limit) entries = entries.slice(entries.length - limit)
  return { entries, cursor: entries.length - 1 }
}

/** Replaces the snapshot of the current entry without creating a new step (e.g. committing a pending edit). */
export function replaceCurrent<S>(h: History<S>, snap: S, now = Date.now()): History<S> {
  const entries = h.entries.slice()
  entries[h.cursor] = { ...entries[h.cursor]!, snap, touchedAt: now }
  return { entries, cursor: h.cursor }
}

/** Removes the current (last) entry — used when an operation is cancelled right after it was recorded. */
export function dropCurrent<S>(h: History<S>): History<S> {
  if (h.cursor <= 0) return h
  return { entries: h.entries.slice(0, h.cursor), cursor: h.cursor - 1 }
}

export const canUndo = <S>(h: History<S>) => h.cursor > 0
export const canRedo = <S>(h: History<S>) => h.cursor < h.entries.length - 1

export function undo<S>(h: History<S>): History<S> {
  return canUndo(h) ? { ...h, cursor: h.cursor - 1 } : h
}
export function redo<S>(h: History<S>): History<S> {
  return canRedo(h) ? { ...h, cursor: h.cursor + 1 } : h
}
export function jump<S>(h: History<S>, index: number): History<S> {
  return index >= 0 && index < h.entries.length ? { ...h, cursor: index } : h
}
export const current = <S>(h: History<S>): S => h.entries[h.cursor]!.snap
