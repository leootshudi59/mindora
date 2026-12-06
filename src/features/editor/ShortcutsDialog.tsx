import { Button } from '@/components/Button'
import { Dialog } from '@/components/Dialog'
import { Kbd } from '@/components/Kbd'
import { useEditorStore } from '@/store/editorStore'
import { MOD } from './menus/ActionsMenu'

const groups: Array<{ title: string; items: Array<[string, string[]]> }> = [
  {
    title: 'Topics',
    items: [
      ['Add child', ['Tab']],
      ['Add sibling', ['Enter']],
      ['Edit text', ['F2']],
      ['New line while editing', ['⇧', 'Enter']],
      ['Duplicate', [MOD, 'D']],
      ['Collapse / expand', ['Space']],
      ['Delete', ['Del']],
    ],
  },
  {
    title: 'Navigation',
    items: [
      ['Select another topic', ['←', '↑', '→', '↓']],
      ['Pan', ['Drag']],
      ['Zoom', [MOD, 'Scroll']],
      ['Search', [MOD, 'F']],
      ['Deselect / close', ['Esc']],
    ],
  },
  {
    title: 'General',
    items: [
      ['Undo', [MOD, 'Z']],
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
      width={460}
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
                <div key={label} className="flex items-center justify-between border-b border-line py-2 last:border-b-0">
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
