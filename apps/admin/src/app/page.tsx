'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { db } from '../lib/db'
import { RequireAdmin } from '../components/RequireAdmin'
import { Icon, type IconName } from '../components/Icon'
import { prettyDate } from '../lib/dates'
import { cleanTitle, isIncomplete } from '../lib/rounds'
import { daysBetween } from '../lib/dates'
import { ministryDay, readingStatus } from '../lib/people'

interface Health {
  incomplete_days: number
  last_scheduled: string | null
  runway_days: number
  members: number
  reference_problems: number
}

interface DayRow {
  id: string
  book_id: string
  scheduled_date: string
  kind: string
  topic_en: string
  topic_am: string
  purpose_en: string
  purpose_am: string
}

interface Engagement {
  scheduled_date: string
  completions: number
}

interface Member {
  id: string
  joined_on: string
}

interface Activity {
  user_id: string
  last_completed_at: string | null
}

const addDays = (iso: string, n: number) => {
  const d = new Date(`${iso}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

async function fetchHome() {
  const { data: todayData } = await db.rpc('ministry_today')
  const today = (todayData as string | null) ?? new Date().toISOString().slice(0, 10)

  // Counts and schedule only. The dashboard has no way to read what a member wrote.
  const [health, engagement, days, books, members, activity] = await Promise.all([
    db.rpc('content_health'),
    db.rpc('ministry_engagement', { p_from: today, p_to: today }),
    db
      .from('devotion_days')
      .select('id, book_id, scheduled_date, kind, topic_en, topic_am, purpose_en, purpose_am')
      .gte('scheduled_date', today)
      .lte('scheduled_date', addDays(today, 7))
      .order('scheduled_date'),
    db.from('books').select('id, title_en'),
    db.from('profiles').select('id, joined_on'),
    db.rpc('admin_member_activity'),
  ])

  const last = new Map(
    ((activity.data as Activity[] | null) ?? []).map((row) => [
      row.user_id,
      row.last_completed_at ? ministryDay(row.last_completed_at) : null,
    ]),
  )
  const people = (members.data as Member[] | null) ?? []
  const statuses = people.map((m) => readingStatus(last.get(m.id) ?? null, m.joined_on, today))

  return {
    today,
    health: (health.data as Health[] | null)?.[0] ?? null,
    readToday: Number(((engagement.data as Engagement[] | null) ?? []).find((e) => e.scheduled_date === today)?.completions ?? 0),
    days: (days.data as DayRow[] | null) ?? [],
    bookTitle: new Map(((books.data as Array<{ id: string; title_en: string }> | null) ?? []).map((b) => [b.id, cleanTitle(b.title_en)])),
    members: people.length,
    regular: statuses.filter((s) => s === 'regular').length,
    stopped: statuses.filter((s) => s === 'stopped').length,
    newThisWeek: people.filter((m) => daysBetween(m.joined_on, today) <= 7).length,
  }
}

interface Attention {
  tone: 'crit' | 'warn'
  icon: IconName
  title: string
  sub: string
  href: string
  cta: string
}

/**
 * Where a leader starts. Not charts: what is happening today, what needs doing, and a few numbers.
 * Everything that needs an action says what the action is and goes straight to it.
 */
export default function Home() {
  return (
    <RequireAdmin>
      <HomeInner />
    </RequireAdmin>
  )
}

function HomeInner() {
  const [data, setData] = useState<Awaited<ReturnType<typeof fetchHome>> | null>(null)

  useEffect(() => {
    let cancelled = false
    void (async () => {
      const next = await fetchHome()
      if (!cancelled) setData(next)
    })()
    return () => {
      cancelled = true
    }
  }, [])

  if (!data) return <p className="muted">Loading…</p>
  const { today, health, readToday, days, bookTitle, members, regular, stopped, newThisWeek } = data

  const todayDay = days.find((d) => d.scheduled_date === today)
  const upcoming = days.filter((d) => d.scheduled_date > today)
  const runway = health?.last_scheduled ? Number(health.runway_days ?? 0) : null
  const missingText = days.filter((d) => isIncomplete(d)).length

  // Most urgent first. A schedule about to run out is the only item with a deadline, so it leads.
  const tasks: Attention[] = []
  if (health?.last_scheduled === null || runway === null) {
    tasks.push({
      tone: 'crit', icon: 'schedule', title: 'Nothing is scheduled',
      sub: 'Members will see “nothing scheduled” until a round is added.',
      href: '/books', cta: 'Add a round',
    })
  } else if (runway <= 7) {
    tasks.push({
      tone: runway <= 3 ? 'crit' : 'warn', icon: 'schedule',
      title: runway <= 0 ? 'The schedule has run out' : `The schedule runs out in ${runway} ${runway === 1 ? 'day' : 'days'}`,
      sub: `The last day is ${prettyDate(health!.last_scheduled!)}. Add the next round so members aren’t left without a devotion.`,
      href: '/books', cta: 'Add the next round',
    })
  }
  if (missingText > 0) {
    tasks.push({
      tone: 'warn', icon: 'library',
      title: `${missingText} of the next 8 days ${missingText === 1 ? 'is' : 'are'} missing English or Amharic text`,
      sub: 'Members will see the gap when the day arrives.',
      href: '/books', cta: 'Fix in Studies',
    })
  }
  if (newThisWeek > 0) {
    tasks.push({
      tone: 'warn', icon: 'users',
      title: `${newThisWeek} new ${newThisWeek === 1 ? 'person' : 'people'} this week`,
      sub: 'Say hello — you can see who joined on the People page.',
      href: '/users', cta: 'See who joined',
    })
  }
  if (stopped > 0) {
    tasks.push({
      tone: 'warn', icon: 'alert',
      title: `${stopped} ${stopped === 1 ? 'person hasn’t' : 'people haven’t'} read in 10 days or more`,
      sub: 'A message or a visit might help.',
      href: '/users', cta: 'See who',
    })
  }
  if (health?.reference_problems) {
    tasks.push({
      tone: 'warn', icon: 'alert',
      title: `${health.reference_problems} ${health.reference_problems === 1 ? 'verse needs' : 'verses need'} a look`,
      sub: 'A reference couldn’t be read, so it won’t link to the Bible.',
      href: '/books', cta: 'Fix in Studies',
    })
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Home</h1>
          <p className="page-sub">What’s happening today and what needs you.</p>
        </div>
      </div>

      <section className="card" style={{ marginBottom: 14 }}>
        <div className="card-head">
          <h2 className="card-title">Today</h2>
          <span className="card-note">{prettyDate(today)}</span>
        </div>
        <div className="card-body">
          {todayDay ? (
            <div className="spread" style={{ gap: 16 }}>
              <div>
                <div className="muted" style={{ fontSize: '.82rem' }}>{bookTitle.get(todayDay.book_id)}</div>
                <strong style={{ fontSize: '1.05rem' }}>{todayDay.topic_en || '(not written yet)'}</strong>
                <div className="muted" lang="am">{todayDay.topic_am}</div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div className="kpi-value">{readToday}<span className="muted" style={{ fontSize: '1rem' }}> of {members}</span></div>
                <div className="muted" style={{ fontSize: '.82rem' }}>have read it so far</div>
              </div>
            </div>
          ) : (
            <p className="problem" style={{ margin: 0 }}>
              Nothing is scheduled for today, so members see “nothing scheduled”.{' '}
              <Link href="/schedule">Open the schedule</Link>
            </p>
          )}
        </div>
      </section>

      <section className="card" style={{ marginBottom: 14 }}>
        <div className="card-head">
          <h2 className="card-title">Needs you</h2>
          {tasks.length > 0 && <span className="card-note">{tasks.length}</span>}
        </div>
        <div className="card-body">
          {tasks.length === 0 ? (
            <p style={{ margin: 0, color: 'var(--good)' }}>
              ✓ All good. The schedule is full and nobody needs a nudge.
            </p>
          ) : (
            <div className="stack" style={{ gap: 8 }}>
              {tasks.map((task) => (
                <div
                  key={task.title}
                  className="card"
                  style={{
                    padding: '10px 12px', display: 'flex', gap: 12, alignItems: 'center',
                    borderColor: task.tone === 'crit' ? 'var(--crit)' : undefined,
                  }}
                >
                  <span style={{ flex: 'none', color: task.tone === 'crit' ? 'var(--crit)' : 'var(--warn)' }}>
                    <Icon name={task.icon} size={18} />
                  </span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <strong>{task.title}</strong>
                    <div className="muted" style={{ fontSize: '.82rem' }}>{task.sub}</div>
                  </div>
                  <Link href={task.href} className="button small primary" style={{ flex: 'none' }}>
                    {task.cta}
                  </Link>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      <div className="grid-4" style={{ marginBottom: 14 }}>
        <Link href="/users" className="card kpi">
          <div className="kpi-label">Members</div>
          <div className="kpi-value">{members}</div>
        </Link>
        <Link href="/users" className="card kpi">
          <div className="kpi-label">Reading regularly</div>
          <div className="kpi-value">{regular}</div>
          <div className="kpi-foot">{members ? `${Math.round((regular / members) * 100)}% of members` : '—'}</div>
        </Link>
      </div>

      <section className="card">
        <div className="card-head">
          <h2 className="card-title">Coming up</h2>
          <span className="card-note">the next 7 days</span>
          <Link href="/schedule" style={{ marginLeft: 'auto', fontSize: 12, fontWeight: 500 }}>
            Open schedule →
          </Link>
        </div>
        {upcoming.length === 0 ? (
          <div className="card-body">
            <p className="muted" style={{ margin: 0 }}>Nothing scheduled in the next 7 days.</p>
          </div>
        ) : (
          <table>
            <tbody>
              {upcoming.map((day) => (
                <tr key={day.id}>
                  <td className="muted" style={{ width: '11rem' }}>{prettyDate(day.scheduled_date)}</td>
                  <td>
                    {day.topic_en || '(not written yet)'}
                    <div className="faint" style={{ fontSize: '.78rem' }}>{bookTitle.get(day.book_id)}</div>
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    {isIncomplete(day) && <span className="problem" style={{ fontSize: '.78rem' }}>Missing text</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  )
}
