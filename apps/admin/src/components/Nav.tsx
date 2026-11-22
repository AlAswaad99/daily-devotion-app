'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'
import { db } from '../lib/db'
import { roleLabel } from '../lib/people'
import { useSession } from '../lib/session'
import { Icon, type IconName } from './Icon'

/**
 * Five pages for every leader, two more for owners.
 *
 * The names are the jobs a leader does, in the order they come up: see how things are (Home), keep the
 * schedule full (Schedule), write the studies (Studies), look after people (People), and tell them
 * something (Announcements). Owners also get the numbers (Insights) and the rarely-changed controls
 * (Settings), which are kept out of a leader's way so there is less to get lost in.
 */
const LEADER_LINKS: Array<{ href: string; label: string; icon: IconName }> = [
  { href: '/', label: 'Home', icon: 'home' },
  { href: '/schedule', label: 'Schedule', icon: 'schedule' },
  { href: '/books', label: 'Studies', icon: 'library' },
  { href: '/users', label: 'People', icon: 'users' },
  { href: '/announcements', label: 'Announcements', icon: 'bell' },
]

const OWNER_LINKS: Array<{ href: string; label: string; icon: IconName }> = [
  { href: '/insights', label: 'Insights', icon: 'analytics' },
  { href: '/settings', label: 'Settings', icon: 'settings' },
]

interface Attention {
  books: number
  schedule: number
  /** A runway this short is not "5 things to do" — it is a deadline. */
  scheduleIsCritical: boolean
}

interface Tenancy {
  ministry: string
  church: string
}

export function Nav() {
  const path = usePathname()
  const { profile, signOut, isOwnerView } = useSession()
  const [attention, setAttention] = useState<Attention>({
    books: 0,
    schedule: 0,
    scheduleIsCritical: false,
  })
  const [tenancy, setTenancy] = useState<Tenancy | null>(null)

  // A count beside the link is the cheapest way to say "something needs you here"
  // without making an admin open every page to find out.
  useEffect(() => {
    if (!profile) return
    let cancelled = false
    void (async () => {
      const { data } = await db.rpc('content_health')
      const health = (data as Array<Record<string, number>> | null)?.[0]
      if (cancelled || !health) return
      const runway = Number(health.runway_days ?? 99)
      setAttention({
        books: Number(health.incomplete_days ?? 0),
        schedule: Number(health.unscheduled_days ?? 0) + (runway <= 7 ? 1 : 0),
        scheduleIsCritical: runway <= 3,
      })
    })()
    return () => {
      cancelled = true
    }
  }, [profile, path])

  // Which ministry an admin is looking at is not obvious from the data on screen,
  // and it is the one thing every number here is scoped by.
  useEffect(() => {
    if (!profile) return
    let cancelled = false
    void (async () => {
      const [{ data: church }, { data: ministry }] = await Promise.all([
        db.from('churches').select('name_en').eq('id', profile.church_id).maybeSingle(),
        db.from('ministries').select('name_en').eq('id', profile.ministry_id).maybeSingle(),
      ])
      if (cancelled) return
      setTenancy({
        church: (church as { name_en: string } | null)?.name_en ?? '',
        ministry: (ministry as { name_en: string } | null)?.name_en ?? '',
      })
    })()
    return () => {
      cancelled = true
    }
  }, [profile])

  const badgeFor = (href: string) =>
    href === '/books' ? attention.books : href === '/schedule' ? attention.schedule : 0

  const initials = (profile?.display_name ?? '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('')

  return (
    <nav className="rail">
      <div className="brand">
        <div className="brand-mark">
          {/* eslint-disable-next-line @next/next/no-img-element -- the favicon itself, at its own public route */}
          <img src="/icon.png" alt="" />
        </div>
        <div className="brand-name">Elfegn</div>
        <div className="brand-tag">Admin</div>
      </div>

      {tenancy && (
        <div className="rail-context">
          <div className="who">{tenancy.ministry}</div>
          <div className="where">{tenancy.church}</div>
        </div>
      )}

      {[
        { label: null, items: LEADER_LINKS },
        ...(isOwnerView ? [{ label: 'Owner', items: OWNER_LINKS }] : []),
      ].map((group) => (
        <div className="rail-group" key={group.label ?? 'main'}>
          {group.label && <div className="rail-label">{group.label}</div>}
          {group.items.map((link) => {
            const badge = badgeFor(link.href)
            const tone = link.href === '/schedule' && attention.scheduleIsCritical ? 'crit' : 'warn'
            const active = link.href === '/' ? path === '/' : path === link.href || path.startsWith(`${link.href}/`)
            return (
              <Link
                key={link.href}
                href={link.href}
                className="rail-link"
                aria-current={active ? 'page' : undefined}
              >
                <Icon name={link.icon} />
                <span>{link.label}</span>
                {badge > 0 && <span className={`rail-count ${tone}`}>{badge}</span>}
              </Link>
            )
          })}
        </div>
      ))}

      {profile && (
        <div className="rail-foot">
          <span className="avatar">{initials}</span>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 12, fontWeight: 500, color: 'var(--shell-ink)', lineHeight: 1.3 }}>
              {profile.display_name}
            </div>
            <div style={{ fontSize: 10.5, color: 'var(--shell-ink-3)' }}>
              {roleLabel(profile.role)}
            </div>
          </div>
          <button onClick={() => void signOut()} title="Sign out" aria-label="Sign out">
            <Icon name="signOut" size={15} />
          </button>
        </div>
      )}
    </nav>
  )
}
