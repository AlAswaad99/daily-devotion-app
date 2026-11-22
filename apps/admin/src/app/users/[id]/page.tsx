'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { use, useCallback, useEffect, useState } from 'react'
import { db } from '../../../lib/db'
import { useSession } from '../../../lib/session'
import { RequireAdmin } from '../../../components/RequireAdmin'
import { ConfirmModal } from '../../../components/ConfirmModal'
import { useToast } from '../../../components/Toast'
import { prettyDate } from '../../../lib/dates'
import { explain } from '../../../lib/rounds'
import {
  agoLabel, hourLabel, initials, minutes, ministryDay, readingStatus, roleLabel, STATUS_LABEL,
  STATUS_PILL, type Role,
} from '../../../lib/people'

interface Member {
  id: string
  display_name: string
  role: Role
  ui_language: 'en' | 'am'
  part_of_day: string
  joined_on: string
}

/** What a leader can see of how one member reads: when, and for how long. Never what they write. */
interface Activity {
  user_id: string
  completions_60d: number
  last_completed_at: string | null
  usual_hour: number | null
  median_seconds: number | null
}

interface Recent {
  scheduled_date: string
  completed_at: string
  reading_seconds: number
  method: 'live' | 'backfill' | 'repair'
  confirmed_early: boolean
}

async function fetchMember(id: string) {
  const [{ data: m }, { data: a }, { data: r }, { data: today }] = await Promise.all([
    db
      .from('profiles')
      .select('id, display_name, role, ui_language, part_of_day, joined_on')
      .eq('id', id)
      .maybeSingle(),
    db.rpc('admin_member_activity'),
    db.rpc('admin_member_recent', { p_user: id, p_limit: 14 }),
    db.rpc('ministry_today'),
  ])
  return {
    member: (m as Member | null) ?? null,
    activity: ((a as Activity[] | null) ?? []).find((row) => row.user_id === id) ?? null,
    recent: (r as Recent[] | null) ?? [],
    today: (today as string | null) ?? new Date().toISOString().slice(0, 10),
  }
}

export default function MemberPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  return (
    <RequireAdmin>
      <MemberInner id={id} />
    </RequireAdmin>
  )
}

const ROLE_HELP: Record<Role, string> = {
  user: 'A member reads the devotions. They cannot open this dashboard.',
  admin: 'A leader can run studies, the schedule, people and announcements.',
  owner: 'An owner can do everything a leader can, and is the only one who can change roles.',
}

function MemberInner({ id }: { id: string }) {
  const { profile } = useSession()
  const { push } = useToast()
  const router = useRouter()
  const [removing, setRemoving] = useState(false)
  const [data, setData] = useState<Awaited<ReturnType<typeof fetchMember>> | null>(null)
  const [newRole, setNewRole] = useState<Role | null>(null)

  const refresh = useCallback(async () => setData(await fetchMember(id)), [id])

  useEffect(() => {
    let cancelled = false
    void (async () => {
      const next = await fetchMember(id)
      if (!cancelled) setData(next)
    })()
    return () => {
      cancelled = true
    }
  }, [id])

  if (!data || !profile) return <p className="muted">Loading…</p>
  const { member, activity, recent, today } = data
  if (!member) {
    return (
      <div className="card">
        <strong>That member isn’t here</strong>
        <p className="sub" style={{ margin: '.3rem 0 0' }}>
          They may have left. <Link href="/users">Back to members</Link>
        </p>
      </div>
    )
  }

  const last = activity?.last_completed_at ? ministryDay(activity.last_completed_at) : null
  const status = readingStatus(last, member.joined_on, today)
  const isOwner = profile.role === 'owner'
  const isSelf = member.id === profile.id

  return (
    <>
      <div className="page-head">
        <div className="spread">
          <div className="row" style={{ gap: 12 }}>
            <span className="avatar" style={{ width: 40, height: 40, fontSize: 14 }}>
              {initials(member.display_name)}
            </span>
            <div>
              <h2 style={{ margin: 0 }}>{member.display_name}</h2>
              <div className="row" style={{ marginTop: 4 }}>
                <span className={`pill ${STATUS_PILL[status]}`}>{STATUS_LABEL[status]}</span>
                {member.role !== 'user' && <span className="pill">{roleLabel(member.role)}</span>}
              </div>
            </div>
          </div>
          <Link href="/users" className="button">
            ← Members
          </Link>
        </div>
      </div>

      <div className="grid-4" style={{ marginBottom: 14 }}>
        <div className="card kpi">
          <div className="kpi-label">Last read</div>
          <div className="kpi-value" style={{ fontSize: 20 }}>{agoLabel(last, today)}</div>
          <div className="kpi-foot">{last ? prettyDate(last) : 'Has not finished a day yet'}</div>
        </div>
        <div className="card kpi">
          <div className="kpi-label">Usually reads</div>
          <div className="kpi-value" style={{ fontSize: 20 }}>
            {activity?.usual_hour != null ? `around ${hourLabel(activity.usual_hour)}` : '—'}
          </div>
          <div className="kpi-foot">{activity ? `${activity.completions_60d} days in the last 60` : ' '}</div>
        </div>
        <div className="card kpi">
          <div className="kpi-label">Reads for</div>
          <div className="kpi-value" style={{ fontSize: 20 }}>{minutes(activity?.median_seconds ?? null)}</div>
          <div className="kpi-foot">a typical day</div>
        </div>
        <div className="card kpi">
          <div className="kpi-label">Joined</div>
          <div className="kpi-value" style={{ fontSize: 20 }}>{prettyDate(member.joined_on)}</div>
          <div className="kpi-foot">
            Reads in {member.ui_language === 'am' ? 'Amharic' : 'English'}
          </div>
        </div>
      </div>

      <section className="card" style={{ marginBottom: 14 }}>
        <div className="card-head">
          <h2 className="card-title">Recent days</h2>
          <span className="card-note">the last 14 they finished</span>
        </div>
        {recent.length === 0 ? (
          <div className="card-body">
            <p className="muted" style={{ margin: 0 }}>Nothing finished yet.</p>
          </div>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Devotion day</th>
                <th>Finished</th>
                <th>Read for</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {recent.map((r) => (
                <tr key={`${r.scheduled_date}-${r.completed_at}`}>
                  <td>{prettyDate(r.scheduled_date)}</td>
                  <td className="muted">{agoLabel(ministryDay(r.completed_at), today)}</td>
                  <td>{minutes(r.reading_seconds)}</td>
                  <td className="faint" style={{ fontSize: 11 }}>
                    {r.method === 'backfill' ? 'caught up later' : r.method === 'repair' ? 'repaired' : ''}
                    {r.confirmed_early ? ' · finished early' : ''}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {isOwner && !isSelf && (
        <section className="card">
          <div className="card-head">
            <h2 className="card-title">Role</h2>
            <span className="card-note">only an owner can change this</span>
          </div>
          <div className="card-body stack">
            <div className="row" style={{ gap: 6 }}>
              {(['user', 'admin', 'owner'] as Role[]).map((role) => (
                <button
                  key={role}
                  type="button"
                  className={`small${member.role === role ? ' primary' : ''}`}
                  aria-pressed={member.role === role}
                  disabled={member.role === role}
                  onClick={() => setNewRole(role)}
                >
                  {roleLabel(role)}
                </button>
              ))}
            </div>
            <p className="muted" style={{ margin: 0, fontSize: '.85rem' }}>{ROLE_HELP[member.role]}</p>
          </div>
        </section>
      )}

      {member.role === 'user' && !isSelf && (
        <section className="card" style={{ marginTop: 14 }}>
          <div className="card-head">
            <h2 className="card-title">Remove from the ministry</h2>
          </div>
          <div className="card-body stack">
            <p className="muted" style={{ margin: 0, fontSize: '.85rem' }}>
              They stop seeing devotions and drop out of the counts and messages. Nothing they have
              read or written is deleted, and you can bring them back at any time from the Members page.
            </p>
            <div>
              <button className="danger" onClick={() => setRemoving(true)}>
                Remove {member.display_name}
              </button>
            </div>
          </div>
        </section>
      )}

      {removing && (
        <ConfirmModal
          title={`Remove ${member.display_name}?`}
          body="They will no longer be able to read devotions or get messages, and will stop appearing in your counts. Nothing is deleted, and you can restore them later."
          confirmLabel="Remove"
          tone="danger"
          onCancel={() => setRemoving(false)}
          onConfirm={async () => {
            const { error } = await db.rpc('remove_member', { p_user: member.id })
            if (error) return explain(error)
            push('success', `${member.display_name} was removed. You can restore them from the Members page.`)
            router.push('/users')
            return null
          }}
        />
      )}

      {newRole && (
        <ConfirmModal
          title={`Make ${member.display_name} ${newRole === 'user' ? 'a member' : `a ${roleLabel(newRole).toLowerCase()}`}?`}
          body={ROLE_HELP[newRole]}
          confirmLabel={`Make ${roleLabel(newRole).toLowerCase()}`}
          tone={newRole === 'user' ? 'danger' : 'default'}
          onCancel={() => setNewRole(null)}
          onConfirm={async () => {
            const { error } = await db.rpc('set_member_role', { p_user: member.id, p_role: newRole })
            if (error) return explain(error)
            setNewRole(null)
            push('success', `${member.display_name} is now ${newRole === 'user' ? 'a member' : `a ${roleLabel(newRole).toLowerCase()}`}.`)
            await refresh()
            return null
          }}
        />
      )}
    </>
  )
}
