import { useMemo } from 'react'
import { instantiateTemplate, type MapTemplate } from '@/services/templates'
import { useLibraryActions } from './LibraryActions'
import { MapPreview } from './MapPreview'

/** A template tile: a live preview of what the map looks like, one click to start from it. */
export function TemplateCard({ template, folderId = null }: { template: MapTemplate; folderId?: string | null }) {
  const a = useLibraryActions()
  const map = useMemo(() => instantiateTemplate(template), [template])
  return (
    <button
      type="button"
      data-template={template.id}
      onClick={() => a.newMapFromTemplate(template.id, folderId)}
      className="group flex flex-col overflow-hidden rounded-md bg-surface text-left shadow-card transition-shadow duration-[180ms] ease-mm hover:shadow-[var(--mm-shadow-card-hover)]"
    >
      <div className="aspect-[16/10] overflow-hidden border-b border-line">
        <MapPreview map={map} className="size-full" />
      </div>
      <div className="px-3.5 pt-3 pb-3.5">
        <div className="truncate text-sm leading-5 font-semibold">{template.name}</div>
        <div className="mt-0.5 line-clamp-2 text-xs leading-4 text-ink-3">{template.description}</div>
      </div>
    </button>
  )
}
