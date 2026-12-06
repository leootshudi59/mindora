const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' })
const dateFmt = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', year: 'numeric' })
const timeFmt = new Intl.DateTimeFormat('en', { hour: 'numeric', minute: '2-digit' })

/** "2 minutes ago", "yesterday" … falls back to a calendar date after a week. */
export function relativeTime(ts: number, now = Date.now()): string {
  const diff = ts - now
  const abs = Math.abs(diff)
  const min = 60_000
  if (abs < min) return 'just now'
  if (abs < 60 * min) return rtf.format(Math.round(diff / min), 'minute')
  if (abs < 24 * 60 * min) return rtf.format(Math.round(diff / (60 * min)), 'hour')
  if (abs < 7 * 24 * 60 * min) return rtf.format(Math.round(diff / (24 * 60 * min)), 'day')
  return dateFmt.format(ts)
}

export function formatDate(ts: number): string {
  return dateFmt.format(ts)
}

export function formatTime(ts: number): string {
  return timeFmt.format(ts)
}
