import { useEffect } from 'react'
import { imageFiles } from '@/features/media/images'
import { useEditorStore } from '@/store/editorStore'

/**
 * Global keyboard shortcuts of the editor (the list shown by ShortcutsDialog mirrors this file).
 *
 * - `mod` is ⌘ on macOS and Ctrl on Windows / Linux.
 * - Letter shortcuts that use Alt are matched on `event.code`, because on macOS Option+C produces "ç".
 * - Nothing here fires while the user is typing (text field, topic being edited, open dialog):
 *   those have their own handlers, so shortcuts never interfere with text entry.
 * - Copy / cut / paste use the browser's native clipboard events, which work without permission prompts
 *   and behave identically on every platform.
 */

const TYPING = 'input, textarea, select, [contenteditable="true"]'
const MODAL = '[role="dialog"][aria-modal="true"]'

const isTyping = (t: EventTarget | null) => !!(t as HTMLElement | null)?.closest?.(TYPING)
const modalOpen = () => !!document.querySelector(MODAL)

export function useEditorHotkeys() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const s = useEditorStore.getState()
      if (!s.map || s.status !== 'ready') return
      if (modalOpen()) return
      const key = e.key
      const lower = key.toLowerCase()
      const mod = e.metaKey || e.ctrlKey
      const typing = isTyping(e.target)

      // always available
      if (mod && key === '/') {
        e.preventDefault()
        s.setShortcutsOpen(true)
        return
      }
      if (mod && lower === 'f' && s.viewMode === 'map' && !s.presenting) {
        e.preventDefault()
        s.openSearch()
        return
      }

      if (s.presenting) {
        if (key === 'Escape') s.stopPresentation()
        else if (['ArrowRight', 'ArrowDown', ' ', 'PageDown', 'Enter'].includes(key)) s.stepPresentation(1)
        else if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'].includes(key)) s.stepPresentation(-1)
        else return
        e.preventDefault()
        return
      }

      if (typing || s.editing) return

      // ---- history (available in both views) --------------------------------
      if (mod && !e.altKey && lower === 'z') {
        e.preventDefault()
        if (e.shiftKey) s.redo()
        else s.undo()
        return
      }
      if (mod && !e.altKey && lower === 'y') {
        e.preventDefault()
        s.redo()
        return
      }
      if (s.viewMode !== 'map') return

      // ---- Escape: leave the innermost mode --------------------------------
      if (key === 'Escape') {
        if (s.connectMode) s.cancelConnect()
        else if (s.searchOpen) s.closeSearch()
        else if (s.selectedConnectionId) s.selectConnection(null)
        else if (s.selectedBoundaryId) s.selectBoundary(null)
        else s.select(null)
        return
      }

      // ---- ⌘/Ctrl combinations -----------------------------------------------
      if (mod && !e.altKey) {
        switch (lower) {
          case 'a':
            e.preventDefault()
            s.selectAll()
            return
          case 'd':
            e.preventDefault()
            s.duplicateNode()
            return
          case 'b':
            e.preventDefault()
            s.toggleBold()
            return
          case 'i':
            e.preventDefault()
            s.toggleItalic()
            return
          case 'k':
            if (s.selectedId) {
              e.preventDefault()
              s.setLinkFor(s.selectedId)
            }
            return
          default:
            return // C / V / X are handled by the clipboard events below
        }
      }
      if (mod) return

      // ---- Alt combinations (matched on the physical key) --------------------
      if (e.altKey) {
        if (e.code === 'KeyC') {
          e.preventDefault()
          s.startConnect()
        } else if (e.code === 'KeyN' && s.selectedId) {
          e.preventDefault()
          s.setNotesFor(s.selectedId)
        } else if (key === 'ArrowUp' || key === 'ArrowDown') {
          e.preventDefault()
          s.reorder(key === 'ArrowUp' ? -1 : 1)
        }
        return
      }

      // ---- plain keys ----------------------------------------------------------
      const id = s.selectedId
      switch (key) {
        case 'Tab':
          if (!id) return
          e.preventDefault()
          if (e.shiftKey) s.outdent(id)
          else s.addChild(id)
          break
        case 'Insert':
          if (!id) return
          e.preventDefault()
          s.addChild(id)
          break
        case 'Enter':
          if (!id) return
          e.preventDefault()
          s.addSibling(id, e.shiftKey ? 'before' : 'after')
          break
        case 'F2':
          if (!id) return
          e.preventDefault()
          s.startEdit(id)
          break
        case ' ':
          if (!id) return
          e.preventDefault()
          s.toggleCollapse(id)
          break
        case 'Delete':
        case 'Backspace':
          e.preventDefault()
          if (s.selectedConnectionId) s.removeConnection(s.selectedConnectionId)
          else if (s.selectedBoundaryId) s.removeBoundary(s.selectedBoundaryId)
          else if (id) s.deleteNode(id)
          break
        case 'ArrowUp':
        case 'ArrowDown':
        case 'ArrowLeft':
        case 'ArrowRight':
          e.preventDefault()
          s.navigate(key.replace('Arrow', '').toLowerCase() as 'up' | 'down' | 'left' | 'right')
          break
        case 'Home':
          e.preventDefault()
          s.select(s.map.rootId)
          break
        case '+':
        case '=':
          e.preventDefault()
          s.zoomBy(1.2)
          break
        case '-':
        case '_':
          e.preventDefault()
          s.zoomBy(1 / 1.2)
          break
        case '0':
          e.preventDefault()
          s.zoomTo(1)
          break
        default:
      }
    }

    // Native clipboard events: no permission prompt, same behaviour on every platform.
    const clipboardActive = (e: ClipboardEvent) => {
      const s = useEditorStore.getState()
      return !!s.map && s.status === 'ready' && s.viewMode === 'map' && !s.presenting && !s.editing && !isTyping(e.target) && !modalOpen()
    }
    const onCopy = (e: ClipboardEvent) => {
      if (!clipboardActive(e)) return
      const text = useEditorStore.getState().copy()
      if (text === null) return
      e.clipboardData?.setData('text/plain', text)
      e.preventDefault()
    }
    const onCut = (e: ClipboardEvent) => {
      if (!clipboardActive(e)) return
      const text = useEditorStore.getState().cut()
      if (text === null) return
      e.clipboardData?.setData('text/plain', text)
      e.preventDefault()
    }
    const onPaste = (e: ClipboardEvent) => {
      if (!clipboardActive(e)) return
      const text = e.clipboardData?.getData('text/plain') ?? ''
      const s = useEditorStore.getState()
      const images = imageFiles(e.clipboardData)
      // spreadsheets and word processors add a picture of the text they copy: the text wins, unless it is just the file name
      if (images.length && (!text.trim() || images.some((f) => f.name === text.trim()))) {
        e.preventDefault()
        void s.addImages(images, { nodeId: s.selectedId ?? undefined })
        return
      }
      if (s.paste(text)) e.preventDefault()
    }

    window.addEventListener('keydown', onKey)
    document.addEventListener('copy', onCopy)
    document.addEventListener('cut', onCut)
    document.addEventListener('paste', onPaste)
    return () => {
      window.removeEventListener('keydown', onKey)
      document.removeEventListener('copy', onCopy)
      document.removeEventListener('cut', onCut)
      document.removeEventListener('paste', onPaste)
    }
  }, [])
}
