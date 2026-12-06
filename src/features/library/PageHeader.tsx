import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import type { Folder } from '@/types'

interface Props {
  title: string
  subtitle?: ReactNode
  /** folder trail (Mind maps pages) */
  trail?: Folder[]
  actions?: ReactNode
}

export function PageHeader({ title, subtitle, trail, actions }: Props) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3 px-4 pt-6 pb-5 sm:px-8 sm:pt-8">
      <div className="min-w-0">
        {trail ? (
          <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1 text-2xl leading-9 font-bold">
            <Link to="/maps" className={trail.length ? 'text-ink-3 hover:text-ink' : ''}>
              Mind maps
            </Link>
            {trail.map((f, i) => (
              <span key={f.id} className="flex items-center gap-1">
                <ChevronRight size={20} className="text-ink-4" />
                {i === trail.length - 1 ? (
                  <h1 className="m-0 text-2xl leading-9 font-bold">{f.name}</h1>
                ) : (
                  <Link to={`/maps/folder/${f.id}`} className="text-ink-3 hover:text-ink">
                    {f.name}
                  </Link>
                )}
              </span>
            ))}
          </nav>
        ) : (
          <h1 className="m-0 text-2xl leading-9 font-bold">{title}</h1>
        )}
        {subtitle && <p className="m-0 mt-1 text-sm text-ink-2">{subtitle}</p>}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </header>
  )
}
