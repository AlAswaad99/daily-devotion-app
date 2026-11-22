'use client'

import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'
import { formatEthiopic } from '@abide/domain'
import { db } from '../lib/db'
import { Icon } from './Icon'
import { SearchPalette } from './SearchPalette'

/**
 * The bar carries the three things that are true on every page: where you are,
 * how to get anywhere, and what today is in both calendars.
 *
 * Today is not decoration. Every date on every page is an Ethiopian date over a
 * Gregorian one, and `ministry_today()` — not the laptop's clock — decides which
 * day the ministry is on, because an admin abroad would otherwise schedule against
 * the wrong day.
 */
const CRUMBS: Record<string, { section: string; page: string }> = {
  '/': { section: 'Elfegn', page: 'Home' },
  '/schedule': { section: 'Elfegn', page: 'Schedule' },
  '/books': { section: 'Elfegn', page: 'Studies' },
  '/books/import': { section: 'Studies', page: 'Import a study' },
  '/users': { section: 'Elfegn', page: 'People' },
  '/announcements': { section: 'Elfegn', page: 'Announcements' },
  '/insights': { section: 'Owner', page: 'Insights' },
  '/settings': { section: 'Owner', page: 'Settings' },
  '/settings/messages': { section: 'Settings', page: 'Automatic messages' },
  '/settings/greetings': { section: 'Settings', page: 'Greetings' },
}

function crumbsFor(path: string): { section: string; page: string } {
  if (CRUMBS[path]) return CRUMBS[path]
  if (path.startsWith('/books/')) return { section: 'Studies', page: 'Book' }
  if (path.startsWith('/days/')) return { section: 'Studies', page: 'Day' }
  if (path.startsWith('/users/')) return { section: 'People', page: 'Person' }
  return { section: 'Elfegn', page: 'Admin' }
}

export function TopBar() {
  const path = usePathname()
  const [today, setToday] = useState<string | null>(null)
  const { section, page } = crumbsFor(path)

  useEffect(() => {
    let cancelled = false
    void (async () => {
      const { data } = await db.rpc('ministry_today')
      if (!cancelled) setToday((data as string | null) ?? new Date().toISOString().slice(0, 10))
    })()
    return () => {
      cancelled = true
    }
  }, [])

  return (
    <header className="topbar">
      <div className="crumbs">
        <span>{section}</span>
        <Icon name="chevron" size={13} strokeWidth={1.6} />
        <span className="here">{page}</span>
      </div>

      <SearchPalette />

      {today && (
        <div className="today-chip" title="Today in the ministry's timezone">
          <span className="ec">{formatEthiopic(today, 'en')}</span>
          <span className="gr">{today}</span>
        </div>
      )}
    </header>
  )
}
