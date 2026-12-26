import { Image as ImageIcon, MoreHorizontal, Network, Paintbrush, Plus, Smile } from 'lucide-react'
import { useEditorStore } from '@/store/editorStore'
import { useBreakpoint } from '@/hooks/useMediaQuery'
import { ToolMenuButton } from './controls/ToolMenuButton'
import { ActionsMenu } from './menus/ActionsMenu'
import { IconsMenu } from './menus/IconsMenu'
import { ImageMenu } from './menus/ImageMenu'
import { LayoutMenu } from './menus/LayoutMenu'
import { MoreMenu } from './menus/MoreMenu'
import { StyleMenu } from './menus/StyleMenu'
import { layoutFor } from './engine/layoutCache'
import { isFamily } from './model/family'

const toolbarWidth = (buttons: number) => buttons * 36 + (buttons - 1) * 2 + 8 + 4 // buttons + gaps + padding (px)
const TOOLBAR_H = 44
const GAP = 14

/** Contextual toolbar that floats next to the selected topic. */
export function FloatingToolbar() {
  const map = useEditorStore((s) => s.map)
  const selectedId = useEditorStore((s) => s.selectedId)
  const editing = useEditorStore((s) => s.editing)
  const camera = useEditorStore((s) => s.camera)
  const viewport = useEditorStore((s) => s.canvas)
  const drag = useEditorStore((s) => s.drag)
  const bp = useBreakpoint()

  if (!map || !selectedId || editing || drag || !viewport.w) return null
  const item = layoutFor(map).items[selectedId]
  if (!item) return null

  const sx = camera.x + item.x * camera.k
  const sy = camera.y + item.y * camera.k
  const sw = item.w * camera.k
  const sh = item.h * camera.k

  // keep out of the top controls area (≈ 64px, 112px on phones) and the bottom bar
  const topLimit = bp === 'phone' ? 116 : 68
  const bottomLimit = viewport.h - 64
  const nodeOffscreen = sx + sw < 0 || sx > viewport.w || sy + sh < topLimit - 40 || sy > bottomLimit + 40
  if (nodeOffscreen) return null

  let top = sy - TOOLBAR_H - GAP
  let above = true
  if (top < topLimit) {
    top = sy + sh + GAP
    above = false
  }
  top = Math.min(Math.max(top, topLimit), bottomLimit - TOOLBAR_H)
  const family = isFamily(map) // one layout only: no Layout button
  const width = toolbarWidth(family ? 5 : 6)
  const left = Math.min(Math.max(sx + sw / 2 - width / 2, 8), viewport.w - width - 8)
  const place = above ? 'top' : 'bottom'

  return (
    <div className="mm-toolbar" style={{ left, top, transformOrigin: above ? '50% 100%' : '50% 0%' }} role="toolbar" aria-label="Topic tools" onPointerDown={(e) => e.stopPropagation()}>
      <ToolMenuButton label="Style" icon={<Paintbrush size={20} />} placement={place} tooltipSide={above ? 'top' : 'bottom'} popoverClassName="overflow-y-auto max-h-[min(560px,calc(100dvh-24px))]">
        {() => <StyleMenu />}
      </ToolMenuButton>
      <ToolMenuButton label="Actions" icon={<Plus size={20} />} placement={place} tooltipSide={above ? 'top' : 'bottom'} popoverClassName="min-w-[270px]">
        {(close) => <ActionsMenu onDone={close} />}
      </ToolMenuButton>
      <ToolMenuButton label="Icons & emojis" icon={<Smile size={20} />} placement={place} tooltipSide={above ? 'top' : 'bottom'}>
        {(close) => <IconsMenu onDone={close} />}
      </ToolMenuButton>
      <ToolMenuButton label={family ? 'Photo' : 'Image'} icon={<ImageIcon size={20} />} placement={place} tooltipSide={above ? 'top' : 'bottom'}>
        {(close) => <ImageMenu onDone={close} />}
      </ToolMenuButton>
      {!family && (
        <ToolMenuButton label="Layout" icon={<Network size={20} />} placement={place} tooltipSide={above ? 'top' : 'bottom'}>
          {(close) => <LayoutMenu onDone={close} scope={selectedId === map.rootId ? 'map' : 'branch'} />}
        </ToolMenuButton>
      )}
      <div className="mm-toolbar__sep" aria-hidden="true" />
      <ToolMenuButton label="More options" icon={<MoreHorizontal size={20} />} placement={place} tooltipSide={above ? 'top' : 'bottom'}>
        {(close) => <MoreMenu onDone={close} />}
      </ToolMenuButton>
    </div>
  )
}
