import { useEffect, useState } from 'react'
import { getAsset, putAsset } from '@/services/assets'
import { STORED_TYPES } from './portable'

/** Bringing pictures into the app, and showing them. Everything happens in the browser. */

export class ImageError extends Error {}

/** Longest side kept: sharp at 4× zoom at the usual sizes, a few hundred KB instead of the many MB of a phone photo. */
const MAX_SIDE = 1600
/** A file in a stored format is kept byte for byte below this size (animations and transparency survive). */
const KEEP_BYTES = 1_500_000

export interface StoredImage {
  assetId: string
  /** natural size, in pixels */
  width: number
  height: number
}

/** Decodes, shrinks if needed and stores a picture. Throws `ImageError` with a message for the user when it can't be read. */
export async function storeImage(file: Blob): Promise<StoredImage> {
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    try {
      await img.decode()
    } catch {
      throw new ImageError(`${file instanceof File && file.name ? `“${file.name}”` : 'This file'} can’t be read as an image. Try a JPEG, PNG, WebP or GIF.`)
    }
    // a vector image may have no size of its own
    const width = img.naturalWidth || 600
    const height = img.naturalHeight || 600
    const type = file.type as (typeof STORED_TYPES)[number]
    // photos are always re-encoded: that applies their orientation and drops the place where they were taken
    const keep = type !== 'image/jpeg' && STORED_TYPES.includes(type) && (type === 'image/gif' ? file.size < KEEP_BYTES * 4 : file.size < KEEP_BYTES && Math.max(width, height) <= MAX_SIDE)
    const blob = keep ? file : await redraw(img, width, height, type === 'image/jpeg')
    return { assetId: await putAsset(blob.type, await blob.arrayBuffer()), width, height }
  } finally {
    URL.revokeObjectURL(url)
  }
}

async function redraw(img: CanvasImageSource, width: number, height: number, photo: boolean, side = MAX_SIDE): Promise<Blob> {
  const k = Math.min(1, side / Math.max(width, height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(width * k))
  canvas.height = Math.max(1, Math.round(height * k))
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new ImageError('This image is too large for this browser.')
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
  const type = photo || isOpaque(ctx) ? 'image/jpeg' : 'image/png'
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.9))
  if (!blob) throw new ImageError('This image is too large for this browser.')
  return blob
}

function isOpaque(ctx: CanvasRenderingContext2D): boolean {
  const { data } = ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height)
  for (let i = 3; i < data.length; i += 4) if (data[i]! < 255) return false
  return true
}

/** Opens the file chooser of the system. Resolves with nothing when it is cancelled. */
export function pickImages(multiple = false): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = 'image/*'
    input.multiple = multiple
    input.hidden = true
    const done = () => {
      resolve(Array.from(input.files ?? []))
      input.remove()
    }
    input.addEventListener('change', done)
    input.addEventListener('cancel', done)
    document.body.appendChild(input) // some browsers ignore a detached input
    input.click()
  })
}

/** The pictures carried by a paste or a drop. */
export const imageFiles = (data: DataTransfer | null): File[] => Array.from(data?.files ?? []).filter((f) => f.type.startsWith('image/'))

/* ------------------------------------------------------------------ */
/* Display                                                             */
/* ------------------------------------------------------------------ */

/** One object URL per picture and size, kept for the session (ids come from the content: they never go stale). */
const urls = new Map<string, string>()
const loading = new Map<string, Promise<string | null>>()
const THUMB_SIDE = 320

async function load(id: string, thumb: boolean): Promise<string | null> {
  const row = await getAsset(id)
  if (!row) return null
  const blob = new Blob([row.bytes], { type: row.mime })
  if (!thumb) return URL.createObjectURL(blob)
  // library cards show many maps at once: decoding full pictures there would be a waste
  const bmp = await createImageBitmap(blob)
  const small = Math.max(bmp.width, bmp.height) > THUMB_SIDE ? await redraw(bmp, bmp.width, bmp.height, false, THUMB_SIDE) : blob
  bmp.close()
  return URL.createObjectURL(small)
}

/** URL of a stored picture: `undefined` while loading, `null` when it is missing. */
export function useImageUrl(id: string, thumb = false): string | null | undefined {
  const key = thumb ? `${id}:thumb` : id
  const [state, setState] = useState<{ key: string; url: string | null } | null>(null)
  const known = urls.get(key)
  useEffect(() => {
    if (urls.has(key)) return
    let alive = true
    let p = loading.get(key)
    if (!p) {
      p = load(id, thumb).catch(() => null)
      loading.set(key, p)
      void p.then((url) => {
        loading.delete(key)
        if (url) urls.set(key, url)
      })
    }
    void p.then((url) => alive && setState({ key, url }))
    return () => {
      alive = false
    }
  }, [key, id, thumb])
  return known ?? (state?.key === key ? state.url : undefined)
}
