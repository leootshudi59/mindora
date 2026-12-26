import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ChevronLeft, ChevronsDownUp, ChevronsUpDown, Copy, Download, History, Keyboard, Menu, Network, Palette, Pencil, Save, Search, Star, Trash2 } from 'lucide-react'
import { IconButton } from '@/components/IconButton'
import { MenuItem, MenuLabel, MenuList, MenuSeparator } from '@/components/Menu'
import { mapRepository } from '@/services/mapRepository'
import { flushSave } from '@/store/autosave'
import { useEditorStore } from '@/store/editorStore'
import { useUiStore } from '@/store/uiStore'
import { cloneMap } from '@/utils/tree'
import { LayoutMenu } from '../menus/LayoutMenu'
import { isFamily } from '../model/family'
import { LevelsRow } from '../menus/MoreMenu'
import { MOD } from '../menus/ActionsMenu'
import { ThemesMenu } from '../menus/ThemesMenu'
import { ToolMenuButton } from './ToolMenuButton'

function TitleField() {
  const title = useEditorStore((s) => s.map?.title ?? '')
  const setTitle = useEditorStore((s) => s.setTitle)
  const [value, setValue] = useState(title)
  useEffect(() => setValue(title), [title])
  return (
    <input
      id="map-title-input"
      value={value}
      aria-label="Mind map title"
      maxLength={120}
      spellCheck={false}
      onChange={(e) => setValue(e.target.value)}
      onFocus={(e) => e.target.select()}
      onBlur={() => {
        setTitle(value)
        setValue(useEditorStore.getState().map?.title ?? value)
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur()
        if (e.key === 'Escape') {
          setValue(title)
          e.currentTarget.blur()
        }
        e.stopPropagation()
      }}
      className="h-9 min-w-0 flex-1 rounded-md bg-transparent px-2 text-sm font-semibold text-ink transition-shadow duration-[120ms] outline-none hover:bg-surface-1 focus:bg-surface focus:shadow-[0_0_0_2px_var(--mm-brand)]"
      style={{ maxWidth: 'min(28ch, 100%)', width: `${Math.min(Math.max(value.length, 10), 28) + 3}ch` }}
    />
  )
}

/** "…" configuration menu of the map (rename, favourite, duplicate, export, shortcuts, trash). */
export function MapConfigMenu() {
  const navigate = useNavigate()
  const map = useEditorStore((s) => s.map)
  const patchMeta = useEditorStore((s) => s.patchMeta)
  const setExportOpen = useEditorStore((s) => s.setExportOpen)
  const setShortcutsOpen = useEditorStore((s) => s.setShortcutsOpen)
  const setVersionsOpen = useEditorStore((s) => s.setVersionsOpen)
  const setAllCollapsed = useEditorStore((s) => s.setAllCollapsed)
  const toast = useUiStore((s) => s.toast)
  if (!map) return null
  return (
    <ToolMenuButton label="Map menu" icon={<Menu size={20} />} popoverClassName="min-w-[250px] max-h-[min(640px,calc(100dvh-24px))] overflow-y-auto">
      {(close) => {
        const run = (fn: () => void | Promise<void>) => () => {
          close()
          void fn()
        }
        return (
          <MenuList label="Map menu">
            <MenuItem icon={<Pencil size={18} />} label="Rename" onClick={run(() => {
              requestAnimationFrame(() => document.getElementById('map-title-input')?.focus())
            })} />
            <MenuItem
              icon={<Star size={18} fill={map.favorite ? 'currentColor' : 'none'} />}
              label={map.favorite ? 'Remove from Favorites' : 'Add to Favorites'}
              onClick={run(() => {
                patchMeta({ favorite: !map.favorite })
                toast(map.favorite ? 'Removed from Favorites' : 'Added to Favorites')
              })}
            />
            <MenuItem
              icon={<Copy size={18} />}
              label="Duplicate map"
              onClick={run(async () => {
                await flushSave()
                const copy = cloneMap(useEditorStore.getState().map!)
                await mapRepository.put(copy)
                navigate(`/map/${copy.id}`)
              })}
            />
            <MenuItem icon={<Download size={18} />} label="Export…" onClick={run(() => setExportOpen(true))} />
            <MenuSeparator />
            <MenuItem icon={<Save size={18} />} label="Save a version…" onClick={run(() => setVersionsOpen(true))} />
            <MenuItem icon={<History size={18} />} label="Version history…" onClick={run(() => setVersionsOpen(true))} />
            <MenuSeparator />
            <MenuLabel>Show levels</MenuLabel>
            <LevelsRow onDone={close} />
            <MenuItem icon={<ChevronsDownUp size={18} />} label="Collapse all" onClick={run(() => setAllCollapsed(true))} />
            <MenuItem icon={<ChevronsUpDown size={18} />} label="Expand all" onClick={run(() => setAllCollapsed(false))} />
            <MenuSeparator />
            <MenuItem icon={<Keyboard size={18} />} label="Keyboard shortcuts" shortcut={`${MOD} /`} onClick={run(() => setShortcutsOpen(true))} />
            <MenuSeparator />
            <MenuItem
              icon={<Trash2 size={18} />}
              label="Move to Trash"
              danger
              onClick={run(async () => {
                patchMeta({ trashedAt: Date.now() })
                await flushSave()
                useUiStore.getState().toast('Moved to Trash')
                navigate('/')
              })}
            />
          </MenuList>
        )
      }}
    </ToolMenuButton>
  )
}

interface Props {
  /** phone layout: only back / title / menu live here */
  compact?: boolean
}

export function TopLeftControls({ compact }: Props) {
  const family = useEditorStore((st) => isFamily(st.map)) // a family tree has a single layout
  const navigate = useNavigate()
  const openSearch = useEditorStore((s) => s.openSearch)
  const searchOpen = useEditorStore((s) => s.searchOpen)
  const closeSearch = useEditorStore((s) => s.closeSearch)
  return (
    <div className="mm-float flex min-w-0 items-center gap-0.5 p-1" role="toolbar" aria-label="Map">
      <IconButton
        label="Back to library"
        onClick={async () => {
          await flushSave()
          navigate('/')
        }}
      >
        <ChevronLeft size={22} />
      </IconButton>
      <TitleField />
      <MapConfigMenu />
      {!compact && (
        <>
          <span className="mx-0.5 h-5 w-px shrink-0 bg-line" aria-hidden="true" />
          <ToolMenuButton label="Themes" icon={<Palette size={20} />} popoverClassName="max-h-[min(560px,calc(100dvh-24px))] overflow-y-auto">
            {(close) => <ThemesMenu onDone={close} />}
          </ToolMenuButton>
          {!family && (
            <ToolMenuButton label="Layout" icon={<Network size={20} />} popoverClassName="max-h-[min(560px,calc(100dvh-24px))] overflow-y-auto">
              {(close) => <LayoutMenu onDone={close} scope="map" />}
            </ToolMenuButton>
          )}
          <IconButton label="Search" shortcut={`${MOD} F`} active={searchOpen} onClick={() => (searchOpen ? closeSearch() : openSearch())}>
            <Search size={20} />
          </IconButton>
        </>
      )}
    </div>
  )
}

/** Themes / layout / search buttons shown on their own row on phones. */
export function PhoneToolsLeft() {
  const family = useEditorStore((st) => isFamily(st.map)) // a family tree has a single layout
  const openSearch = useEditorStore((s) => s.openSearch)
  const searchOpen = useEditorStore((s) => s.searchOpen)
  const closeSearch = useEditorStore((s) => s.closeSearch)
  return (
    <>
      <ToolMenuButton label="Themes" icon={<Palette size={20} />}>
        {(close) => <ThemesMenu onDone={close} />}
      </ToolMenuButton>
      {!family && (
        <ToolMenuButton label="Layout" icon={<Network size={20} />} popoverClassName="max-h-[min(560px,calc(100dvh-24px))] overflow-y-auto">
          {(close) => <LayoutMenu onDone={close} scope="map" />}
        </ToolMenuButton>
      )}
      <IconButton label="Search" active={searchOpen} onClick={() => (searchOpen ? closeSearch() : openSearch())}>
        <Search size={20} />
      </IconButton>
    </>
  )
}
