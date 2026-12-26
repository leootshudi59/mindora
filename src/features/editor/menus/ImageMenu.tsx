import { useRef } from 'react'
import { ImagePlus, Replace, Trash2 } from 'lucide-react'
import { Button } from '@/components/Button'
import { TextField } from '@/components/TextField'
import { pickImages } from '@/features/media/images'
import { useEditorStore } from '@/store/editorStore'
import { cn } from '@/utils/cn'
import { isFamily } from '../model/family'
import { IMAGE_SIZES, imageOf } from '../model/media'
import { MOD } from './ActionsMenu'

/** Image of the selected topic: add, resize, describe, replace, remove. */
export function ImageMenu({ onDone }: { onDone: () => void }) {
  const id = useEditorStore((s) => s.selectedId)
  const node = useEditorStore((s) => (s.selectedId ? s.map?.nodes[s.selectedId] : undefined))
  const family = useEditorStore((s) => isFamily(s.map))
  const addImages = useEditorStore((s) => s.addImages)
  const resizeImage = useEditorStore((s) => s.resizeImage)
  const setImageAlt = useEditorStore((s) => s.setImageAlt)
  const removeImage = useEditorStore((s) => s.removeImage)
  const visit = useRef(0)
  if (!id || !node) return null
  const image = imageOf(node)
  const choose = async () => {
    onDone()
    const files = await pickImages()
    if (files.length) await addImages(files, { nodeId: id, replace: true })
  }

  if (!image) {
    return (
      <div className="flex w-[min(264px,100vw)] flex-col items-start gap-1 p-2">
        <Button variant="ghost" icon={<ImagePlus size={18} />} onClick={() => void choose()}>
          {family ? 'Choose a photo…' : 'Choose an image…'}
        </Button>
        <p className="m-0 px-2 pb-1 text-xs text-ink-3">
          Or paste one ({MOD} V), or drop a file on {family ? 'a person' : 'the map'}. Images stay on this device.
        </p>
      </div>
    )
  }

  const side = Math.max(image.width, image.height)
  return (
    <div className="w-[288px] p-3 max-sm:w-full">
      <div className="mb-3 flex gap-1" role="group" aria-label="Image size">
        {IMAGE_SIZES.map((s) => (
          <button
            key={s.label}
            type="button"
            aria-pressed={side === s.side}
            onClick={() => resizeImage(id, (image.width * s.side) / side, `size:${Date.now()}`)}
            className={cn('h-9 flex-1 rounded-sm text-sm font-semibold transition-colors duration-[120ms]', side === s.side ? 'bg-brand-100 text-brand' : 'bg-surface-1 text-ink-2 hover:bg-surface-2 hover:text-ink')}
          >
            {s.label}
          </button>
        ))}
      </div>
      <TextField
        label="Description"
        placeholder="What the image shows"
        autoComplete="off"
        value={image.alt ?? ''}
        onFocus={() => {
          visit.current = Date.now()
        }}
        onChange={(e) => setImageAlt(id, e.target.value, String(visit.current))}
        onKeyDown={(e) => {
          if (e.key === 'Enter') onDone()
        }}
      />
      <div className="mt-2 flex gap-1 border-t border-line pt-2">
        <Button variant="ghost" size="sm" className="flex-1" icon={<Replace size={16} />} onClick={() => void choose()}>
          Replace…
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="flex-1"
          icon={<Trash2 size={16} />}
          onClick={() => {
            onDone()
            removeImage(id)
          }}
        >
          Remove
        </Button>
      </div>
    </div>
  )
}
