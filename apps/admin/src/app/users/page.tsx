'use client'

import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'
import { db } from '../../lib/db'
import { RequireAdmin } from '../../components/RequireAdmin'
import { useToast } from '../../components/Toast'
import { explain } from '../../lib/rounds'
import { Icon } from '../../components/Icon'
import { daysBetween } from '../../lib/dates'
import {
  agoLabel, initials, ministryDay, readingStatus, roleLabel, STATUS_LABEL, STATUS_PILL,
  type ReadingStatus, type Role,
} from '../../lib/people'

interface Member {
  id: string
  display_name: string
  role: Role
  ui_language: 'en' | 'am'
  joined_on: string
}

interface Activity {
  user_id: string
  last_completed_at: string | null
}

/** Someone who has started joining but has no profile yet. */
interface Joining {
  phone: string
  telegram_linked_at: string | null
  verified_at: string | null
  has_profile: boolean
}

interface Removed {
  id: string
  display_name: string
  removed_at: string
}

async function fetchMembers() {
  const [{ data: m }, { data: a }, { data: today }, { data: gone }, { data: joining }] = await Promise.all([
    db.from('profiles').select('id, display_name, role, ui_language, joined_on').order('display_name'),
    db.rpc('admin_member_activity'),
    db.rpc('ministry_today'),
    db.rpc('removed_members'),
    db.rpc('admin_onboarding_pipeline'),
  ])
  const last = new Map(
    ((a as Activity[] | null) ?? []).map((row) => [
      row.user_id,
      row.last_completed_at ? ministryDay(row.last_completed_at) : null,
    ]),
  )
  return {
    members: (m as Member[] | null) ?? [],
    removed: (gone as Removed[] | null) ?? [],
    joining: ((joining as Joining[] | null) ?? []).filter((j) => !j.has_profile),
    last,
    today: (today as string | null) ?? new Date().toISOString().slice(0, 10),
  }
}

type Filter = 'all' | 'new' | 'slipping' | 'stopped'

/**
 * Who is in the ministry, and who might need a word.
 *
 * A leader opens this to answer "how is everyone doing?", so the list leads with how each person is
 * reading, not with when they joined or what language they use. Details are one tap away on the
 * person's own page. What people write is not here and cannot be: the database gives a leader no way
 * to read a reflection or a note.
 */
export default function Members() {
  return (
    <RequireAdmin>
      <MembersInner />
    </RequireAdmin>
  )
}

function MembersInner() {
  const { push } = useToast()
  const [data, setData] = useState<Awaited<ReturnType<typeof fetchMembers>> | null>(null)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('all')

  useEffect(() => {
    let cancelled = false
    void (async () => {
      const next = await fetchMembers()
      if (!cancelled) setData(next)
    })()
    return () => {
      cancelled = true
    }
  }, [])

  const rows = useMemo(() => {
    if (!data) return []
    return data.members.map((member) => {
      const last = data.last.get(member.id) ?? null
      return {
        member,
        last,
        status: readingStatus(last, member.joined_on, data.today),
        newThisWeek: daysBetween(member.joined_on, data.today) <= 7,
      }
    })
  }, [data])

  if (!data) return <p className="muted">Loading…</p>

  const count = (status: ReadingStatus) => rows.filter((r) => r.status === status).length
  const needle = query.trim().toLowerCase()
  const shown = rows.filter((r) => {
    if (needle && !r.member.display_name.toLowerCase().includes(needle)) return false
    if (filter === 'new') return r.newThisWeek
    if (filter === 'slipping') return r.status === 'slipping'
    if (filter === 'stopped') return r.status === 'stopped'
    return true
  })

  const chips: Array<{ key: Filter; label: string; n: number }> = [
    { key: 'all', label: 'Everyone', n: rows.length },
    { key: 'new', label: 'New this week', n: rows.filter((r) => r.newThisWeek).length },
    { key: 'slipping', label: 'Slipping', n: count('slipping') },
    { key: 'stopped', label: 'Stopped', n: count('stopped') },
  ]

  return (
    <>
      <div className="page-head">
        <div>
          <h1>People</h1>
          <p className="page-sub">
            Everyone who has joined, and how they are reading. Tap a name for details. What people
            write is private — leaders can see when someone finishes a devotion, never what they
            wrote.
          </p>
        </div>
      </div>

      <div className="grid-4" style={{ marginBottom: 14 }}>
        <div className="card kpi">
          <div className="kpi-label">Members</div>
          <div className="kpi-value">{rows.length}</div>
        </div>
        <div className="card kpi">
          <div className="kpi-label">Reading regularly</div>
          <div className="kpi-value">{count('regular')}</div>
          <div className="kpi-foot">finished a day in the last 3 days</div>
        </div>
        <div className="card kpi">
          <div className="kpi-label">Slipping</div>
          <div className="kpi-value" style={{ color: count('slipping') ? 'var(--warn)' : undefined }}>
            {count('slipping')}
          </div>
          <div className="kpi-foot">last read 3 to 9 days ago</div>
        </div>
        <div className="card kpi">
          <div className="kpi-label">Stopped</div>
          <div className="kpi-value" style={{ color: count('stopped') ? 'var(--crit)' : undefined }}>
            {count('stopped')}
          </div>
          <div className="kpi-foot">10 days or more</div>
        </div>
      </div>

      <section className="card">
        <div className="card-head" style={{ flexWrap: 'wrap', gap: 8 }}>
          <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
            {chips.map((chip) => (
              <button
                key={chip.key}
                type="button"
                className={`small${filter === chip.key ? ' primary' : ''}`}
                aria-pressed={filter === chip.key}
                onClick={() => setFilter(chip.key)}
              >
                {chip.label} · {chip.n}
              </button>
            ))}
          </div>
          <div className="search" style={{ marginLeft: 'auto', width: 220 }}>
            <Icon name="search" size={14} />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Find a member…"
              aria-label="Find a member"
              style={{
                border: 'none', background: 'none', padding: 0, minHeight: 0, height: 20,
                fontSize: 12.5, boxShadow: 'none',
              }}
            />
          </div>
        </div>

        {shown.length === 0 ? (
          <div className="card-body">
            <p className="muted" style={{ margin: 0 }}>
              {rows.length === 0
                ? 'Nobody has joined yet.'
                : 'Nobody matches. Try another filter or name.'}
            </p>
          </div>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Member</th>
                <th>Reading</th>
                <th>Last read</th>
                <th>Language</th>
              </tr>
            </thead>
            <tbody>
              {shown.map(({ member, last, status, newThisWeek }) => (
                <tr key={member.id}>
                  <td>
                    <Link href={`/users/${member.id}`} className="row" style={{ gap: 9, color: 'inherit' }}>
                      <span className="avatar" style={{ width: 26, height: 26, fontSize: 10 }}>
                        {initials(member.display_name)}
                      </span>
                      <span className="t-strong">{member.display_name}</span>
                      {member.role !== 'user' && <span className="pill">{roleLabel(member.role)}</span>}
                      {newThisWeek && <span className="pill draft">New</span>}
                    </Link>
                  </td>
                  <td>
                    <span className={`pill ${STATUS_PILL[status]}`}>{STATUS_LABEL[status]}</span>
                  </td>
                  <td className="muted">{agoLabel(last, data.today)}</td>
                  <td className="muted">
                    {member.ui_language === 'am' ? <span lang="am">አማርኛ</span> : 'English'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {data.joining.length > 0 && (
        <details className="card" style={{ marginTop: 14, padding: '10px 14px' }}>
          <summary style={{ cursor: 'pointer' }}>Still signing up · {data.joining.length}</summary>
          <p className="muted" style={{ margin: '10px 0 0', fontSize: '.85rem' }}>
            These people have started joining but aren’t members yet. Their join code is sent to them
            on Telegram automatically. If someone has been stuck for days, a quick call usually sorts it.
          </p>
          <table style={{ marginTop: 10 }}>
            <tbody>
              {data.joining.map((person) => (
                <tr key={person.phone}>
                  <td className="mono">{person.phone}</td>
                  <td className="muted">
                    {!person.telegram_linked_at
                      ? 'Hasn’t opened the Telegram bot yet'
                      : !person.verified_at
                        ? 'Opened the bot, hasn’t entered the sign-in code yet'
                        : 'Signed in — waiting to enter their join code'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      )}

      {data.removed.length > 0 && (
        <details className="card" style={{ marginTop: 14, padding: '10px 14px' }}>
          <summary style={{ cursor: 'pointer' }}>
            Removed members · {data.removed.length}
          </summary>
          <table style={{ marginTop: 10 }}>
            <tbody>
              {data.removed.map((person) => (
                <tr key={person.id}>
                  <td className="t-strong">{person.display_name}</td>
                  <td className="muted">removed {agoLabel(ministryDay(person.removed_at), data.today)}</td>
                  <td style={{ textAlign: 'right' }}>
                    <button
                      className="small"
                      onClick={async () => {
                        const { error } = await db.rpc('restore_member', { p_user: person.id })
                        if (error) {
                          push('error', explain(error) ?? 'Could not restore.')
                          return
                        }
                        push('success', `${person.display_name} is back.`)
                        setData(await fetchMembers())
                      }}
                    >
                      Restore
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      )}
    </>
  )
}
