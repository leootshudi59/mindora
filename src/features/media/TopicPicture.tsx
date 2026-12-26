import { useRef, useState } from 'react'
import { ImageOff } from 'lucide-react'
import type { TopicImage } from '@/features/editor/model/media'
import { useEditorStore } from '@/store/editorStore'
import { useImageUrl } from './images'

interface Props {
  nodeId: string
  image: TopicImage
  /** show the handle that changes the size */
  resizable: boolean
}

/** The image of a topic in the editor. */
export function TopicPicture({ nodeId, image, resizable }: Props) {
  const url = useImageUrl(image.assetId)
  const [broken, setBroken] = useState<string | null>(null)
  const drag = useRef<{ x: number; width: number; session: number } | null>(null)
  return (
    <span className="mm-node__image" style={{ width: image.width, height: image.height }}>
      {url && broken !== url ? (
        <img src={url} alt={image.alt ?? ''} draggable={false} decoding="async" onError={() => setBroken(url)} />
      ) : (
        url !== undefined && (
          <span className="mm-node__noimage" role="img" aria-label="Image not available" title="Image not available">
            <ImageOff size={20} />
          </span>
        )
      )}
      {resizable && (
        <span
          className="mm-node__resize"
          aria-hidden="true"
          title="Drag to resize"
          onPointerDown={(e) => {
            if (e.button !== 0) return
            e.stopPropagation()
            e.preventDefault()
            e.currentTarget.setPointerCapture(e.pointerId)
            drag.current = { x: e.clientX, width: image.width, session: Date.now() }
          }}
          onPointerMove={(e) => {
            const d = drag.current
            if (!d) return
            e.stopPropagation()
            const s = useEditorStore.getState()
            s.resizeImage(nodeId, d.width + (e.clientX - d.x) / s.camera.k, `drag:${d.session}`)
          }}
          onPointerUp={(e) => {
            e.stopPropagation()
            drag.current = null
          }}
          onPointerCancel={() => {
            drag.current = null
          }}
          onClick={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
        />
      )}
    </span>
  )
}
