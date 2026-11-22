'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { formatEthiopic } from '@abide/domain'
import { db } from '../../../lib/db'
import { useSession } from '../../../lib/session'
import { RequireOwner } from '../../../components/RequireOwner'
import { ConfirmModal } from '../../../components/ConfirmModal'
import { useToast } from '../../../components/Toast'

type Part = 'morning' | 'afternoon' | 'evening' | 'night'
type Lang = 'en' | 'am'

interface Greeting {
  id: string
  language: Lang
  part: Part | null
  body: string
  starts_on: string | null
  ends_on: string | null
  enabled: boolean
}

const PARTS: Array<{ value: Part; label: string }> = [
  { value: 'morning', label: 'Morning' },
  { value: 'afternoon', label: 'Afternoon' },
  { value: 'evening', label: 'Evening' },
  { value: 'night', label: 'Night' },
]

const MAX = 120

/** Today in ministry time, which is what decides whether a season is on. */
const ministryToday = () =>
  new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Addis_Ababa' })

const isSeason = (g: Pick<Greeting, 'starts_on' | 'ends_on'>) => g.starts_on !== null && g.ends_on !== null

type Status = 'now' | 'upcoming' | 'ended'
const statusOf = (g: Greeting, today: string): Status =>
  g.ends_on !== null && g.ends_on < today
    ? 'ended'
    : g.starts_on !== null && g.starts_on > today
      ? 'upcoming'
      : 'now'

/** What a member would see: the same rules as the app's, for a sample name. */
function preview(body: string, language: Lang, name: string): string {
  const text = language === 'en' ? body.toLocaleUpperCase() : body
  if (/\{name\}/i.test(text)) return text.replace(/\{name\}/gi, name)
  return `${text}${language === 'am' ? '፣ ' : ', '}${name}`
}

async function fetchGreetings(): Promise<Greeting[]> {
  const { data } = await db
    .from('greeting_messages')
    .select('id, language, part, body, starts_on, ends_on, enabled')
    .order('created_at', { ascending: false })
  return (data as Greeting[] | null) ?? []
}

export default function Greetings() {
  return (
    <RequireOwner>
      <GreetingsInner />
    </RequireOwner>
  )
}

interface Draft {
  id: string | null
  language: Lang
  part: Part | ''
  body: string
  seasonal: boolean
  starts_on: string
  ends_on: string
}

const blank = (): Draft => ({
  id: null, language: 'en', part: '', body: '', seasonal: false, starts_on: '', ends_on: '',
})

function GreetingsInner() {
  const { profile } = useSession()
  const { push } = useToast()
  const [rows, setRows] = useState<Greeting[]>([])
  const [loaded, setLoaded] = useState(false)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [busy, setBusy] = useState(false)
  const [deleting, setDeleting] = useState<Greeting | null>(null)
  const today = ministryToday()

  const load = useCallback(async () => {
    setRows(await fetchGreetings())
    setLoaded(true)
  }, [])

  useEffect(() => {
    let cancelled = false
    void (async () => {
      const data = await fetchGreetings()
      if (!cancelled) {
        setRows(data)
        setLoaded(true)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  const seasons = useMemo(
    () =>
      rows
        .filter(isSeason)
        .sort((a, b) => (b.starts_on ?? '').localeCompare(a.starts_on ?? '')),
    [rows],
  )
  const pool = useMemo(() => rows.filter((g) => !isSeason(g)), [rows])

  const problem = (() => {
    if (!draft) return null
    if (draft.body.trim() === '') return 'Write the greeting.'
    if (draft.body.length > MAX) return `At most ${MAX} characters.`
    if (draft.seasonal) {
      if (!draft.starts_on || !draft.ends_on) return 'A season needs a first and a last day.'
      if (draft.ends_on < draft.starts_on) return 'A season cannot end before it starts.'
    }
    return null
  })()

  const save = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!draft || !profile || problem) return
    setBusy(true)
    const values = {
      language: draft.language,
      part: draft.part === '' ? null : draft.part,
      body: draft.body.trim(),
      starts_on: draft.seasonal ? draft.starts_on : null,
      ends_on: draft.seasonal ? draft.ends_on : null,
    }
    const { error } = draft.id
      ? await db.from('greeting_messages').update(values).eq('id', draft.id)
      : await db
          .from('greeting_messages')
          .insert({ ...values, church_id: profile.church_id, created_by: profile.id })
    setBusy(false)
    if (error) {
      push('error', error.message)
      return
    }
    push('success', draft.id ? 'Greeting updated.' : 'Greeting added.')
    setDraft(null)
    await load()
  }

  const toggle = async (g: Greeting) => {
    const { error } = await db.from('greeting_messages').update({ enabled: !g.enabled }).eq('id', g.id)
    if (error) push('error', error.message)
    await load()
  }

  const remove = async (g: Greeting): Promise<string | null> => {
    const { error } = await db.from('greeting_messages').delete().eq('id', g.id)
    if (error) return error.message
    setDeleting(null)
    push('success', 'Greeting deleted.')
    await load()
    return null
  }

  const edit = (g: Greeting) =>
    setDraft({
      id: g.id,
      language: g.language,
      part: g.part ?? '',
      body: g.body,
      seasonal: isSeason(g),
      starts_on: g.starts_on ?? '',
      ends_on: g.ends_on ?? '',
    })

  const row = (g: Greeting, withDates: boolean) => {
    const status = statusOf(g, today)
    return (
      <tr key={g.id} style={{ opacity: g.enabled ? 1 : 0.55 }}>
        <td style={{ width: '1%' }}>
          <button
            className={`toggle ${g.enabled ? 'on' : 'off'}`}
            onClick={() => void toggle(g)}
            aria-pressed={g.enabled}
            title={g.enabled ? 'Switched on' : 'Switched off'}
          >
            <i />
          </button>
        </td>
        <td>
          <div className="t-strong" lang={g.language} style={{ fontSize: 13 }}>
            {g.body}
          </div>
          <div className="faint" style={{ fontSize: 11 }}>
            {g.language === 'am' ? 'Amharic' : 'English'} ·{' '}
            {PARTS.find((p) => p.value === g.part)?.label ?? 'Any time of day'}
          </div>
        </td>
        {withDates && (
          <td>
            <div style={{ fontSize: 12 }}>
              {formatEthiopic(g.starts_on!, 'en')} → {formatEthiopic(g.ends_on!, 'en')}
            </div>
            <div className="faint mono" style={{ fontSize: 10.5 }}>
              {g.starts_on} → {g.ends_on}
            </div>
          </td>
        )}
        {withDates && (
          <td>
            <span className={`pill${status === 'now' ? ' published' : status === 'ended' ? ' archived' : ''}`}>
              {status === 'now' ? 'In effect' : status === 'upcoming' ? 'Upcoming' : 'Ended'}
            </span>
          </td>
        )}
        <td className="r">
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button className="small" onClick={() => edit(g)}>
              Edit
            </button>
            <button className="small" onClick={() => setDeleting(g)}>
              Delete
            </button>
          </div>
        </td>
      </tr>
    )
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Greetings</h1>
          <p className="page-sub">
            The line above the date on Today. Everyday greetings join the built-in ones for their time
            of day, and the day&rsquo;s pick is drawn from all of them. A seasonal greeting has dates;
            while one is in effect it is the only kind members see, so a season is actually noticed.
            Put <code>{'{name}'}</code> where the member&rsquo;s name should go; without it the name
            follows the greeting.
          </p>
        </div>
        <button className="primary" onClick={() => setDraft(blank())}>
          Add a greeting
        </button>
      </div>

      {draft && (
        <form className="card stack" style={{ marginBottom: 14 }} onSubmit={save}>
          <div className="spread">
            <strong>{draft.id ? 'Edit greeting' : 'New greeting'}</strong>
            <button type="button" className="small" onClick={() => setDraft(null)}>
              Cancel
            </button>
          </div>

          <div className="bilingual">
            <label>
              Language
              <select
                value={draft.language}
                onChange={(e) => setDraft({ ...draft, language: e.target.value as Lang })}
              >
                <option value="en">English</option>
                <option value="am">አማርኛ (Amharic)</option>
              </select>
            </label>
            <label>
              Time of day
              <select
                value={draft.part}
                onChange={(e) => setDraft({ ...draft, part: e.target.value as Part | '' })}
              >
                <option value="">Any time of day</option>
                {PARTS.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label>
            Greeting
            <input
              lang={draft.language}
              value={draft.body}
              maxLength={MAX + 40}
              placeholder={draft.language === 'am' ? 'እንኳን አደረሰህ {name}' : 'Happy Meskel, {name}'}
              onChange={(e) => setDraft({ ...draft, body: e.target.value })}
            />
            <span className="faint" style={{ fontSize: 11 }}>
              {draft.body.length} / {MAX}
            </span>
          </label>

          <label className="row" style={{ gap: 8, alignItems: 'center' }}>
            <input
              type="checkbox"
              checked={draft.seasonal}
              onChange={(e) => setDraft({ ...draft, seasonal: e.target.checked })}
              style={{ width: 'auto' }}
            />
            Seasonal &mdash; only for a few days
          </label>

          {draft.seasonal && (
            <div className="bilingual">
              <label>
                First day
                <input
                  type="date"
                  value={draft.starts_on}
                  onChange={(e) => setDraft({ ...draft, starts_on: e.target.value })}
                />
              </label>
              <label>
                Last day (included)
                <input
                  type="date"
                  value={draft.ends_on}
                  min={draft.starts_on || undefined}
                  onChange={(e) => setDraft({ ...draft, ends_on: e.target.value })}
                />
              </label>
            </div>
          )}

          {draft.body.trim() !== '' && (
            <div className="card" style={{ padding: '10px 13px', background: 'var(--surface-2)' }}>
              <div className="faint" style={{ fontSize: 11, marginBottom: 3 }}>
                What a member named Dani would see
              </div>
              <div lang={draft.language} className="t-strong" style={{ letterSpacing: '.08em', fontSize: 13 }}>
                {preview(draft.body.trim(), draft.language, 'Dani')}
              </div>
            </div>
          )}

          {problem && draft.body !== '' && <p className="problem" style={{ margin: 0 }}>{problem}</p>}
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button type="submit" className="primary" disabled={busy || problem !== null}>
              {draft.id ? 'Save changes' : 'Add greeting'}
            </button>
          </div>
        </form>
      )}

      <section className="card" style={{ marginBottom: 14 }}>
        <div className="card-head">
          <h2 className="card-title">Seasonal</h2>
          <span className="card-note">dated; the only greetings shown while one is in effect</span>
        </div>
        {!loaded ? null : seasons.length === 0 ? (
          <div className="card-body">
            <p className="muted" style={{ margin: 0 }}>
              None yet. Add one for a holiday, with its first and last day.
            </p>
          </div>
        ) : (
          <table>
            <thead>
              <tr>
                <th />
                <th>Greeting</th>
                <th>Dates</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>{seasons.map((g) => row(g, true))}</tbody>
          </table>
        )}
      </section>

      <section className="card">
        <div className="card-head">
          <h2 className="card-title">Everyday</h2>
          <span className="card-note">added to the built-in greetings for their time of day</span>
        </div>
        {!loaded ? null : pool.length === 0 ? (
          <div className="card-body">
            <p className="muted" style={{ margin: 0 }}>
              None yet. Members see only the built-in greetings.
            </p>
          </div>
        ) : (
          <table>
            <thead>
              <tr>
                <th />
                <th>Greeting</th>
                <th />
              </tr>
            </thead>
            <tbody>{pool.map((g) => row(g, false))}</tbody>
          </table>
        )}
      </section>

      {deleting && (
        <ConfirmModal
          title="Delete this greeting?"
          body={
            <>
              <span lang={deleting.language}>&ldquo;{deleting.body}&rdquo;</span> will stop appearing on
              members&rsquo; phones the next time they open the app. To pause it instead, switch it off.
            </>
          }
          confirmLabel="Delete"
          tone="danger"
          onConfirm={() => remove(deleting)}
          onCancel={() => setDeleting(null)}
        />
      )}
    </>
  )
}
