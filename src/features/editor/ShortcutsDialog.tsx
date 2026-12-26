import { Button } from '@/components/Button'
import { Dialog } from '@/components/Dialog'
import { Kbd } from '@/components/Kbd'
import { useEditorStore } from '@/store/editorStore'
import { MOD } from './menus/ActionsMenu'

const ALT = MOD === '⌘' ? '⌥' : 'Alt'

const groups: Array<{ title: string; items: Array<[string, string[]]> }> = [
  {
    title: 'Topics',
    items: [
      ['Add child', ['Tab']],
      ['Add sibling', ['Enter']],
      ['Add sibling above', ['⇧', 'Enter']],
      ['Edit text', ['F2']],
      ['New line while editing', ['⇧', 'Enter']],
      ['Collapse / expand', ['Space']],
      ['Delete', ['Del']],
      ['Move out one level', ['⇧', 'Tab']],
      ['Move up / down among siblings', [ALT, '↑ ↓']],
      ['Add a floating topic', ['Double-click']],
    ],
  },
  {
    title: 'Selection & clipboard',
    items: [
      ['Select another topic', ['←', '↑', '→', '↓']],
      ['Add to selection', ['⇧', 'Click']],
      ['Select with a rectangle', ['⇧', 'Drag']],
      ['Select all', [MOD, 'A']],
      ['Copy / cut / paste', [MOD, 'C · X · V']],
      ['Paste an image into a topic', [MOD, 'V']],
      ['Duplicate', [MOD, 'D']],
    ],
  },
  {
    title: 'Format & links',
    items: [
      ['Bold', [MOD, 'B']],
      ['Italic', [MOD, 'I']],
      ['Add a connection', [ALT, 'C']],
      ['Add / edit a link', [MOD, 'K']],
      ['Add / edit a note', [ALT, 'N']],
    ],
  },
  {
    title: 'View',
    items: [
      ['Pan', ['Drag']],
      ['Zoom at the pointer', ['Scroll']],
      ['Zoom in / out', ['+', '−']],
      ['Reset zoom to 100 %', ['0']],
      ['Search', [MOD, 'F']],
      ['Deselect / exit / close', ['Esc']],
    ],
  },
  {
    title: 'General',
    items: [
      ['Undo', [MOD, 'Z']],
      ['Redo', [MOD, 'Y']],
      ['Redo', [MOD, '⇧', 'Z']],
      ['Keyboard shortcuts', [MOD, '/']],
    ],
  },
]

export function ShortcutsDialog() {
  const open = useEditorStore((s) => s.shortcutsOpen)
  const setOpen = useEditorStore((s) => s.setShortcutsOpen)
  return (
    <Dialog
      open={open}
      onClose={() => setOpen(false)}
      title="Keyboard shortcuts"
      width={500}
      footer={
        <Button variant="primary" type="submit">
          Done
        </Button>
      }
      onSubmit={() => setOpen(false)}
    >
      <div className="flex flex-col gap-4">
        {groups.map((g) => (
          <section key={g.title}>
            <h3 className="m-0 mb-1 text-2xs font-semibold tracking-wide text-ink-3 uppercase">{g.title}</h3>
            <dl className="m-0">
              {g.items.map(([label, keys]) => (
                <div key={label + keys.join()} className="flex items-center justify-between border-b border-line py-2 last:border-b-0">
                  <dt className="text-sm">{label}</dt>
                  <dd className="m-0 flex gap-1">
                    {keys.map((k) => (
                      <Kbd key={k}>{k}</Kbd>
                    ))}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </Dialog>
  )
}
