import { Menu } from 'lucide-react'
import { IconButton } from '@/components/IconButton'
import { LogoMark } from '@/components/Logo'
import { SearchInput } from '@/components/SearchInput'
import { NewMenu } from './NewMenu'

interface Props {
  query: string
  onQuery: (q: string) => void
  onMenu: () => void
}

export function TopBar({ query, onQuery, onMenu }: Props) {
  return (
    <div className="flex h-16 shrink-0 items-center gap-3 px-4 sm:px-8">
      <IconButton label="Open menu" noTooltip className="lg:hidden" onClick={onMenu}>
        <Menu size={22} />
      </IconButton>
      <span className="lg:hidden">
        <LogoMark size={30} />
      </span>
      <SearchInput value={query} onChange={onQuery} placeholder="Search mind maps" wrapperClassName="w-full max-w-[560px] min-w-0 flex-1" />
      <div className="ml-auto lg:hidden">
        <NewMenu size="md" />
      </div>
    </div>
  )
}
