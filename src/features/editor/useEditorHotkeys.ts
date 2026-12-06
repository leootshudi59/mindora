import { useEffect } from 'react'
import { useEditorStore } from '@/store/editorStore'

/** Global keyboard shortcuts of the editor (see ShortcutsDialog for the list). */
export function useEditorHotkeys() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const s = useEditorStore.getState()
      if (!s.map || s.status !== 'ready') return
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) return
      const key = e.key
      const mod = e.metaKey || e.ctrlKey
      const target = e.target as HTMLElement | null
      const typing = !!target?.closest('input, textarea, select, [contenteditable="true"]')

      // always available
      if (mod && key === '/') {
        e.preventDefault()
        s.setShortcutsOpen(true)
        return
      }
      if (mod && key.toLowerCase() === 'f' && s.viewMode === 'map' && !s.presenting) {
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

      if (mod && key.toLowerCase() === 'z') {
        e.preventDefault()
        if (e.shiftKey) s.redo()
        else s.undo()
        return
      }
      if (mod && key.toLowerCase() === 'y') {
        e.preventDefault()
        s.redo()
        return
      }
      if (s.viewMode !== 'map') return

      if (key === 'Escape') {
        if (s.searchOpen) s.closeSearch()
        else s.select(null)
        return
      }
      if (mod && key.toLowerCase() === 'd') {
        e.preventDefault()
        s.duplicateNode()
        return
      }
      if (mod || e.altKey) return

      const id = s.selectedId
      switch (key) {
        case 'Tab':
          if (!id) return
          e.preventDefault()
          s.addChild(id)
          break
        case 'Enter':
          if (!id) return
          e.preventDefault()
          s.addSibling(id)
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
          if (!id) return
          e.preventDefault()
          s.deleteNode(id)
          break
        case 'ArrowUp':
        case 'ArrowDown':
        case 'ArrowLeft':
        case 'ArrowRight':
          e.preventDefault()
          s.navigate(key.replace('Arrow', '').toLowerCase() as 'up' | 'down' | 'left' | 'right')
          break
        default:
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
}
