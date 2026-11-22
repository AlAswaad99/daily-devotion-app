'use client'

import { useCallback, useEffect, useState } from 'react'
import { db } from '../../lib/db'
import { useSession, type AdminProfile } from '../../lib/session'
import { RequireAdmin } from '../../components/RequireAdmin'
import { ConfirmModal } from '../../components/ConfirmModal'
import { useToast } from '../../components/Toast'
import { explain } from '../../lib/rounds'

/*
 * The ministry runs on East Africa Time, and so does scheduling — a leader who travels should not shift
 * when the youth group hears from them.
 *
 * `datetime-local` has no timezone, and both `new Date(value)` and `toLocaleString()` would silently use
 * the browser's. EAT is UTC+3 with no daylight saving, so the conversion is a fixed offset.
 */
const EAT_OFFSET_MINUTES = 3 * 60

/** "2026-08-31T20:00" entered as EAT wall-clock -> the UTC instant it names. */
function eatToInstant(local: string): Date {
  const [date = '', time = ''] = local.split('T')
  const [y = 0, m = 1, d = 1] = date.split('-').map(Number)
  const [hh = 0, mm = 0] = time.split(':').map(Number)
  return new Date(Date.UTC(y, m - 1, d, hh, mm) - EAT_OFFSET_MINUTES * 60_000)
}

/** The reverse, for display: an instant shown as EAT wall-clock, like "Nov 22, 8:00 PM". */
function instantToEat(iso: string): string {
  const shifted = new Date(new Date(iso).getTime() + EAT_OFFSET_MINUTES * 60_000)
  return shifted.toLocaleString('en-US', {
    month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'UTC',
  })
}

interface Summary {
  matched: number
  muted: number
  no_device: number
  skipped_no_copy: number
}

interface Member {
  id: string
  display_name: string
}

/** Who can receive an announcement. The first two map onto the audiences the database already knows. */
const AUDIENCES: Array<{ value: string; label: string; target: Record<string, unknown> }> = [
  { value: 'everyone', label: 'Everyone', target: {} },
  { value: 'slipping', label: 'People who haven’t been reading regularly', target: { streak_below: 3 } },
]

export default function Announcements() {
  return (
    <RequireAdmin>
      <AnnouncementsInner />
    </RequireAdmin>
  )
}

function AnnouncementsInner() {
  const { profile } = useSession()
  // Bumped when something is sent or cancelled, so the lists below show what was just done.
  const [version, setVersion] = useState(0)

  if (!profile) return <p className="muted">Loading…</p>

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Announcements</h1>
          <p className="page-sub">
            Send a message to members’ phones. It arrives as a notification, in the language each
            member reads in.
          </p>
        </div>
      </div>

      <Composer profile={profile} onChanged={() => setVersion((v) => v + 1)} />
      <Waiting version={version} onChanged={() => setVersion((v) => v + 1)} />
      <Sent version={version} />
    </>
  )
}

function Composer({ profile, onChanged }: { profile: AdminProfile; onChanged: () => void }) {
  const { push } = useToast()
  const [titleEn, setTitleEn] = useState('')
  const [titleAm, setTitleAm] = useState('')
  const [bodyEn, setBodyEn] = useState('')
  const [bodyAm, setBodyAm] = useState('')
  const [audience, setAudience] = useState('everyone')
  const [recipient, setRecipient] = useState('')
  const [later, setLater] = useState(false)
  const [when, setWhen] = useState('')
  const [summary, setSummary] = useState<Summary | null>(null)
  const [members, setMembers] = useState<Member[]>([])
  const [confirming, setConfirming] = useState(false)

  // Sending to one person is just an audience of one, so everything downstream behaves the same.
  const target = audience === 'one'
    ? { recipient_id: recipient }
    : (AUDIENCES.find((a) => a.value === audience)?.target ?? {})
  const targetKey = JSON.stringify(target)

  useEffect(() => {
    let cancelled = false
    void (async () => {
      const { data } = await db.from('profiles').select('id, display_name').order('display_name')
      if (!cancelled) setMembers((data as Member[] | null) ?? [])
    })()
    return () => {
      cancelled = true
    }
  }, [])

  // Who this reaches, worked out as the message is written.
  useEffect(() => {
    let cancelled = false
    const timer = setTimeout(() => {
      void (async () => {
        // Nobody chosen yet: there is no group to count.
        if (JSON.parse(targetKey).recipient_id === '') return
        const { data } = await db.rpc('broadcast_audience_summary', {
          p_target: JSON.parse(targetKey),
          p_title_en: titleEn,
          p_title_am: titleAm,
          p_body_en: bodyEn,
          p_body_am: bodyAm,
        })
        if (!cancelled) setSummary((data as Summary[] | null)?.[0] ?? null)
      })()
    }, 300)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [targetKey, titleEn, titleAm, bodyEn, bodyAm])

  const chosen = audience !== 'one' || recipient !== ''
  const hasText = bodyEn.trim() !== '' || bodyAm.trim() !== ''
  const missingAm = hasText && (!titleAm.trim() || !bodyAm.trim())
  const missingEn = hasText && (!titleEn.trim() || !bodyEn.trim())
  const reach = summary?.matched ?? 0
  const unreachable = summary?.no_device ?? 0
  const ready = hasText && (audience !== 'one' || recipient !== '') && (!later || when !== '') && reach > 0

  const clear = () => {
    setTitleEn('')
    setTitleAm('')
    setBodyEn('')
    setBodyAm('')
    setLater(false)
    setWhen('')
  }

  const send = async (): Promise<string | null> => {
    const { data: created, error } = await db
      .from('broadcasts')
      .insert({
        ministry_id: profile.ministry_id,
        title_en: titleEn,
        title_am: titleAm,
        body_en: bodyEn,
        body_am: bodyAm,
        target,
        created_by: profile.id,
        status: 'draft',
      })
      .select('id')
      .single()
    if (error) return explain(error)
    const id = (created as { id: string }).id

    if (later) {
      // Nothing is worked out per member yet: the audience is settled when it goes out, which is what
      // lets it be cancelled in the meantime.
      const { error: scheduleError } = await db.rpc('schedule_broadcast', {
        p_broadcast: id,
        p_at: eatToInstant(when).toISOString(),
      })
      if (scheduleError) return explain(scheduleError)
      push('success', `Scheduled for ${instantToEat(eatToInstant(when).toISOString())}.`)
    } else {
      const { data: sent, error: sendError } = await db.rpc('send_broadcast', { p_broadcast: id })
      if (sendError) return explain(sendError)
      push('success', `Sent to ${sent} ${Number(sent) === 1 ? 'person' : 'people'}. It reaches phones within a few minutes.`)
    }
    clear()
    onChanged()
    return null
  }

  return (
    <form
      className="card stack"
      style={{ marginBottom: 14 }}
      onSubmit={(event) => {
        event.preventDefault()
        setConfirming(true)
      }}
    >
      <strong>New announcement</strong>

      <div className="bilingual">
        <label>
          Heading (English)
          <input value={titleEn} onChange={(e) => setTitleEn(e.target.value)} />
        </label>
        <label>
          ርዕስ (አማርኛ)
          <input lang="am" value={titleAm} onChange={(e) => setTitleAm(e.target.value)} />
        </label>
      </div>
      <div className="bilingual">
        <label>
          Message (English)
          <textarea value={bodyEn} onChange={(e) => setBodyEn(e.target.value)} />
        </label>
        <label>
          መልእክት (አማርኛ)
          <textarea lang="am" value={bodyAm} onChange={(e) => setBodyAm(e.target.value)} />
        </label>
      </div>

      {(missingAm || missingEn) && (
        <p className="problem" style={{ fontSize: '.82rem', margin: 0 }}>
          {missingAm
            ? 'There’s no Amharic yet, so Amharic readers will see the English.'
            : 'There’s no English yet, so English readers will see the Amharic.'}
        </p>
      )}

      <div className="row" style={{ alignItems: 'end', gap: '1rem', flexWrap: 'wrap' }}>
        <label style={{ maxWidth: '22rem' }}>
          Who should get it?
          <select
            value={audience}
            onChange={(e) => {
              setAudience(e.target.value)
              setRecipient('')
            }}
          >
            {AUDIENCES.map((a) => (
              <option key={a.value} value={a.value}>{a.label}</option>
            ))}
            <option value="one">One person</option>
          </select>
        </label>
        {audience === 'one' && (
          <label style={{ maxWidth: '16rem' }}>
            Which person?
            <select value={recipient} onChange={(e) => setRecipient(e.target.value)}>
              <option value="">Choose a person…</option>
              {members.map((m) => (
                <option key={m.id} value={m.id}>{m.display_name || '(no name)'}</option>
              ))}
            </select>
          </label>
        )}
      </div>

      <div className="stack" style={{ gap: '.4rem' }}>
        <label className="choice">
          <input type="radio" checked={!later} onChange={() => setLater(false)} />
          <span>Send it now</span>
        </label>
        <label className="choice">
          <input type="radio" checked={later} onChange={() => setLater(true)} />
          <span>Send it later</span>
        </label>
        {later && (
          <label style={{ maxWidth: '16rem', marginLeft: 24 }}>
            Date and time (Ethiopia time)
            <input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
          </label>
        )}
      </div>

      {hasText && chosen && summary && (
        <p className="muted" style={{ margin: 0, fontSize: '.85rem' }}>
          <strong>{reach} {reach === 1 ? 'person is' : 'people are'} in this group.</strong>
          {unreachable > 0 &&
            (unreachable === 1
              ? ' 1 of them hasn’t set up notifications on their phone, so it can’t reach them.'
              : ` ${unreachable} of them haven’t set up notifications on their phone, so it can’t reach them.`)}
          {summary.muted > 0 && ` ${summary.muted} ${summary.muted === 1 ? 'has' : 'have'} turned announcements off.`}
        </p>
      )}

      <div className="row">
        <button className="primary" type="submit" disabled={!ready}>
          {later ? 'Schedule announcement' : 'Send announcement'}
        </button>
      </div>

      {confirming && (
        <ConfirmModal
          title={later ? 'Schedule this announcement?' : 'Send this announcement?'}
          body={
            later
              ? `It will go to this group of ${reach} on ${instantToEat(eatToInstant(when).toISOString())} (Ethiopia time). Anyone who can’t be reached is skipped. You can cancel it until then.`
              : `It will go to this group of ${reach} right away. Anyone who can’t be reached is skipped. This can’t be taken back.`
          }
          confirmLabel={later ? 'Schedule' : 'Send now'}
          onCancel={() => setConfirming(false)}
          onConfirm={async () => {
            const message = await send()
            if (message) return message
            setConfirming(false)
            return null
          }}
        />
      )}
    </form>
  )
}

interface WaitingRow {
  id: string
  title_en: string
  title_am: string
  scheduled_at: string
}

/** Announcements that have not gone out yet. They can be cancelled because nothing is written per person. */
function Waiting({ version, onChanged }: { version: number; onChanged: () => void }) {
  const { push } = useToast()
  const [rows, setRows] = useState<WaitingRow[]>([])
  const [cancelling, setCancelling] = useState<WaitingRow | null>(null)

  useEffect(() => {
    let cancelled = false
    void (async () => {
      const { data } = await db
        .from('broadcasts')
        .select('id, title_en, title_am, scheduled_at')
        .eq('status', 'scheduled')
        .order('scheduled_at')
      if (!cancelled) setRows((data as WaitingRow[] | null) ?? [])
    })()
    return () => {
      cancelled = true
    }
  }, [version])

  if (rows.length === 0) return null

  return (
    <section className="card" style={{ marginBottom: 14 }}>
      <div className="card-head">
        <h2 className="card-title">Waiting to go out</h2>
      </div>
      <table>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td>{r.title_en || r.title_am || '(no heading)'}</td>
              <td className="muted">{instantToEat(r.scheduled_at)}</td>
              <td style={{ textAlign: 'right' }}>
                <button className="small" onClick={() => setCancelling(r)}>Cancel</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {cancelling && (
        <ConfirmModal
          title="Cancel this announcement?"
          body={`“${cancelling.title_en || cancelling.title_am}” will not be sent.`}
          confirmLabel="Cancel announcement"
          tone="danger"
          onCancel={() => setCancelling(null)}
          onConfirm={async () => {
            const { error } = await db.rpc('cancel_broadcast', { p_broadcast: cancelling.id })
            if (error) return explain(error)
            setCancelling(null)
            push('success', 'Cancelled.')
            onChanged()
            return null
          }}
        />
      )}
    </section>
  )
}

interface SentRow {
  id: string
  title_en: string
  title_am: string
  sent_at: string
  sent: number
  failed: number
  no_device: number
  pending: number
}

/** What happened to announcements that have gone out, as "reached 41 of 43". */
function Sent({ version }: { version: number }) {
  const { push } = useToast()
  const [rows, setRows] = useState<SentRow[]>([])
  const [busy, setBusy] = useState<string | null>(null)

  const load = useCallback(async () => {
    const { data } = await db.rpc('broadcast_delivery_overview', { p_limit: 10 })
    setRows((data as SentRow[] | null) ?? [])
  }, [])

  useEffect(() => {
    let cancelled = false
    void (async () => {
      const { data } = await db.rpc('broadcast_delivery_overview', { p_limit: 10 })
      if (!cancelled) setRows((data as SentRow[] | null) ?? [])
    })()
    return () => {
      cancelled = true
    }
  }, [version])

  const retry = async (row: SentRow) => {
    setBusy(row.id)
    const { error } = await db.rpc('resend_broadcast_failures', { p_broadcast: row.id })
    setBusy(null)
    if (error) {
      push('error', explain(error) ?? 'Could not try again.')
      return
    }
    push('success', 'Trying again — it goes out within a few minutes.')
    await load()
  }

  if (rows.length === 0) return null

  return (
    <section className="card">
      <div className="card-head">
        <h2 className="card-title">Sent</h2>
        <span className="card-note">your last {rows.length}</span>
      </div>
      <table>
        <tbody>
          {rows.map((r) => {
            const total = r.sent + r.failed + r.no_device + r.pending
            return (
              <tr key={r.id}>
                <td>
                  <strong style={{ fontSize: '.88rem' }}>{r.title_en || r.title_am || '(no heading)'}</strong>
                  <div className="faint" style={{ fontSize: '.75rem' }}>
                    {r.sent_at ? instantToEat(r.sent_at) : '—'}
                  </div>
                </td>
                <td>
                  Reached {r.sent} of {total}
                  {r.pending > 0 && <div className="faint" style={{ fontSize: '.75rem' }}>{r.pending} still on the way</div>}
                  {r.no_device > 0 && <div className="faint" style={{ fontSize: '.75rem' }}>{r.no_device} have no phone set up</div>}
                </td>
                <td style={{ textAlign: 'right' }}>
                  {r.failed > 0 && (
                    <button className="small" disabled={busy === r.id} onClick={() => void retry(r)}>
                      Try again for {r.failed}
                    </button>
                  )}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </section>
  )
}
