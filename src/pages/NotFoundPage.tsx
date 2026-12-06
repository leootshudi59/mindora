import { Link } from 'react-router-dom'
import { Compass } from 'lucide-react'
import { Button } from '@/components/Button'
import { EmptyState } from '@/components/EmptyState'

export function NotFoundPage({ what = 'page' }: { what?: 'page' | 'map' }) {
  return (
    <div className="flex h-dvh items-center justify-center bg-surface">
      <EmptyState
        icon={<Compass size={36} />}
        title={what === 'map' ? 'Mind map not found' : 'Page not found'}
        description={what === 'map' ? 'It may have been deleted permanently or the link is wrong.' : 'The page you are looking for does not exist.'}
        action={
          <Link to="/">
            <Button variant="primary">Back to Home</Button>
          </Link>
        }
      />
    </div>
  )
}
