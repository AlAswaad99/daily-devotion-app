'use client'

import Link from 'next/link'
import { useCallback, useEffect, useState } from 'react'
import { db } from '../../lib/db'
import { useSession, type AdminProfile } from '../../lib/session'
import { RequireAdmin } from '../../components/RequireAdmin'
import { ConfirmModal } from '../../components/ConfirmModal'
import { Modal } from '../../components/Modal'
import { useToast } from '../../components/Toast'
import { prettyDate, relativeDay } from '../../lib/dates'
import {
  cleanTitle, dayAfter, explain, isIncomplete, repeatRound, roundName, roundState, scheduleRound,
  unscheduleRound, type RoundState,
} from '../../lib/rounds'
import { ROUND_COLOURS, roundHex, roundLabel, suggestColour, type RoundColour } from '../../lib/round-colours'

interface RoundRow {
  id: string
  church_id: string
  phase_id: string | null
  phase_code: string
  round_code: string
  run_number: number
  queue_position: number | null
  main_verse_en: string
  main_verse_am: string
  status: 'draft' | 'published' | 'archived'
  colour: string
}

interface BookRow {
  id: string
  round_id: string
  sequence: number
  title_en: string
  title_am: string
  status: string
}

interface DayFact {
  book_id: string
  kind: string
  topic_en: string
  topic_am: string
  purpose_en: string
  purpose_am: string
  scheduled_date: string | null
}

interface RoundView {
  round: RoundRow
  books: BookRow[]
  dayCount: number
  missing: number
  firstDate: string | null
  lastDate: string | null
  state: RoundState
  name: string
  perBook: Map<string, { days: number; missing: number }>
}

async function fetchStudies() {
  const [{ data: r }, { data: b }, { data: d }, { data: today }] = await Promise.all([
    db
      .from('rounds')
      .select(
        'id, church_id, phase_id, phase_code, round_code, run_number, queue_position, main_verse_en, main_verse_am, status, colour',
      )
      .order('round_code'),
    db.from('books').select('id, round_id, sequence, title_en, title_am, status').order('sequence'),
    db
      .from('devotion_days')
      .select('book_id, kind, topic_en, topic_am, purpose_en, purpose_am, scheduled_date'),
    db.rpc('ministry_today'),
  ])

  const todayIso = (today as string | null) ?? new Date().toISOString().slice(0, 10)
  const rounds = (r as RoundRow[] | null) ?? []
  const books = (b as BookRow[] | null) ?? []
  const days = (d as DayFact[] | null) ?? []

  const bookRound = new Map(books.map((bk) => [bk.id, bk.round_id]))
  // Two rounds can share a number across phases; only then is the phase worth showing.
  const numberCounts = new Map<number, number>()
  for (const round of rounds) {
    const n = Number(round.round_code) || 0
    numberCounts.set(n, (numberCounts.get(n) ?? 0) + 1)
  }
  const views = rounds.map<RoundView>((round) => {
    const roundBooks = books.filter((bk) => bk.round_id === round.id)
    const perBook = new Map<string, { days: number; missing: number }>()
    let dayCount = 0
    let missing = 0
    let firstDate: string | null = null
    let lastDate: string | null = null
    for (const day of days) {
      if (bookRound.get(day.book_id) !== round.id) continue
      const entry = perBook.get(day.book_id) ?? { days: 0, missing: 0 }
      entry.days += 1
      dayCount += 1
      if (isIncomplete(day)) {
        entry.missing += 1
        missing += 1
      }
      perBook.set(day.book_id, entry)
      if (day.scheduled_date) {
        if (!firstDate || day.scheduled_date < firstDate) firstDate = day.scheduled_date
        if (!lastDate || day.scheduled_date > lastDate) lastDate = day.scheduled_date
      }
    }
    return {
      round,
      books: roundBooks,
      dayCount,
      missing,
      firstDate,
      lastDate,
      state: roundState({ status: round.status, queue_position: round.queue_position, lastDate }, todayIso),
      name: roundName(
        round,
        roundBooks.filter((bk) => bk.status !== 'archived').map((bk) => bk.title_en),
        (numberCounts.get(Number(round.round_code) || 0) ?? 0) > 1 ? round.phase_code : undefined,
      ),
      perBook,
    }
  })

  const lastScheduled = days
    .map((x) => x.scheduled_date)
    .filter((x): x is string => Boolean(x))
    .sort()
    .at(-1) ?? null

  return { views, today: todayIso, lastScheduled }
}

export default function Studies() {
  return (
    <RequireAdmin>
      <StudiesInner />
    </RequireAdmin>
  )
}

function StudiesInner() {
  const { profile } = useSession()
  const { push } = useToast()
  const [data, setData] = useState<Awaited<ReturnType<typeof fetchStudies>> | null>(null)
  const [creating, setCreating] = useState(false)
  const [editing, setEditing] = useState<string | null>(null)
  const [addingBookTo, setAddingBookTo] = useState<string | null>(null)
  const [scheduling, setScheduling] = useState<RoundView | null>(null)
  const [removing, setRemoving] = useState<RoundView | null>(null)
  const [deleting, setDeleting] = useState<RoundView | null>(null)
  const [busy, setBusy] = useState<string | null>(null)

  const refresh = useCallback(async () => setData(await fetchStudies()), [])

  useEffect(() => {
    let cancelled = false
    void (async () => {
      const next = await fetchStudies()
      if (!cancelled) setData(next)
    })()
    return () => {
      cancelled = true
    }
  }, [])

  const runAgain = async (view: RoundView) => {
    setBusy(view.round.id)
    const result = await repeatRound(view.round.id)
    setBusy(null)
    if (result.error) {
      push('error', result.error)
      return
    }
    push('success', `A fresh copy of ${view.name} is ready under “Being prepared”. The first run is untouched.`)
    await refresh()
  }

  if (!data || !profile) return <p className="muted">Loading…</p>

  const { views, today, lastScheduled } = data
  const prepared = views.filter((v) => v.state === 'prepared')
  const scheduled = views
    .filter((v) => v.state === 'scheduled')
    .sort((a, b) => (a.firstDate ?? '').localeCompare(b.firstDate ?? ''))
  const past = views
    .filter((v) => v.state === 'finished' || v.state === 'hidden')
    .sort((a, b) => (b.lastDate ?? '').localeCompare(a.lastDate ?? ''))

  const card = (view: RoundView) => (
    <RoundCard
      key={view.round.id}
      view={view}
      today={today}
      profile={profile}
      busy={busy === view.round.id}
      editing={editing === view.round.id}
      addingBook={addingBookTo === view.round.id}
      takenColours={views.map((v) => v.round.colour)}
      onEdit={() => setEditing(editing === view.round.id ? null : view.round.id)}
      onAddBook={() => setAddingBookTo(addingBookTo === view.round.id ? null : view.round.id)}
      onSchedule={() => setScheduling(view)}
      onRemove={() => setRemoving(view)}
      onDelete={() => setDeleting(view)}
      onRunAgain={() => void runAgain(view)}
      onSaved={async () => {
        setEditing(null)
        setAddingBookTo(null)
        await refresh()
      }}
    />
  )

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Studies</h1>
          <p className="page-sub">
            Write a study here, then add it to the schedule when it is ready. Members see each day
            when its date comes.
          </p>
        </div>
        <div className="head-actions">
          <Link href="/books/import" className="button">
            Import a file
          </Link>
          <button className="primary" onClick={() => setCreating((v) => !v)}>
            {creating ? 'Cancel' : 'New round'}
          </button>
        </div>
      </div>

      {creating && (
        <NewRoundForm
          profile={profile}
          existingCodes={views.map((v) => v.round.round_code)}
          takenColours={views.map((v) => v.round.colour)}
          onDone={async () => {
            setCreating(false)
            await refresh()
          }}
        />
      )}

      <Section title="Being prepared" note="Members can’t see these yet." empty="Nothing is being prepared. Start a new round, import a file, or run a finished round again.">
        {prepared.map(card)}
      </Section>

      <Section
        title="In the schedule"
        note="Live. Members read each day when its date arrives."
        empty="Nothing is scheduled. Add a round from “Being prepared”."
        action={<Link href="/schedule" className="button small">Open schedule</Link>}
      >
        {scheduled.map(card)}
      </Section>

      <Section title="Finished" note="Every day has been read." empty="No finished rounds yet.">
        {past.map(card)}
      </Section>

      {scheduling && (
        <ScheduleModal
          view={scheduling}
          today={today}
          lastScheduled={lastScheduled}
          onCancel={() => setScheduling(null)}
          onConfirm={async (options) => {
            const result = await scheduleRound(scheduling.round, profile.id, options)
            if (result.error) return result.error
            setScheduling(null)
            push(
              'success',
              `${scheduling.name} is in the schedule: ${prettyDate(result.firstDate!)} to ${prettyDate(result.lastDate!)}.`,
            )
            await refresh()
            return null
          }}
        />
      )}

      {removing && (
        <ConfirmModal
          title="Take out of the schedule"
          body={
            <>
              {removing.name} goes back to “Being prepared” and its days lose their dates. Any
              rounds after it move up to fill the gap.
            </>
          }
          confirmLabel="Take out"
          onCancel={() => setRemoving(null)}
          onConfirm={async () => {
            const message = await unscheduleRound(removing.round, profile.id)
            if (message) return message
            setRemoving(null)
            push('success', `${removing.name} is back under “Being prepared”.`)
            await refresh()
            return null
          }}
        />
      )}

      {deleting && (
        <ConfirmModal
          title="Delete this round"
          body={`Delete ${deleting.name}? Its books and days are removed for good. This can’t be undone.`}
          confirmLabel="Delete round"
          tone="danger"
          onCancel={() => setDeleting(null)}
          onConfirm={async () => {
            const { error } = await db.from('rounds').delete().eq('id', deleting.round.id)
            if (error) return explain(error)
            setDeleting(null)
            push('success', 'Round deleted.')
            await refresh()
            return null
          }}
        />
      )}
    </>
  )
}

function Section({
  title, note, empty, action, children,
}: {
  title: string
  note: string
  empty: string
  action?: React.ReactNode
  children: React.ReactNode[]
}) {
  return (
    <section style={{ marginBottom: '2rem' }}>
      <div
        className="spread"
        style={{ marginBottom: '.6rem', paddingBottom: '.35rem', borderBottom: '1px solid var(--line-2)' }}
      >
        <div>
          <strong>{title}</strong> <span className="muted" style={{ fontSize: '.82rem' }}>· {note}</span>
        </div>
        {action}
      </div>
      {children.length === 0 ? <p className="muted" style={{ fontSize: '.85rem' }}>{empty}</p> : children}
    </section>
  )
}

const STATE_PILL: Record<RoundState, { cls: string; label: string }> = {
  prepared: { cls: 'draft', label: 'Being prepared' },
  scheduled: { cls: 'published', label: 'In the schedule' },
  finished: { cls: 'archived', label: 'Finished' },
  hidden: { cls: 'archived', label: 'Hidden' },
}

function RoundCard({
  view, today, profile, busy, editing, addingBook, takenColours,
  onEdit, onAddBook, onSchedule, onRemove, onDelete, onRunAgain, onSaved,
}: {
  view: RoundView
  today: string
  profile: AdminProfile
  busy: boolean
  editing: boolean
  addingBook: boolean
  takenColours: string[]
  onEdit: () => void
  onAddBook: () => void
  onSchedule: () => void
  onRemove: () => void
  onDelete: () => void
  onRunAgain: () => void
  onSaved: () => Promise<void>
}) {
  const { round, books, state } = view
  const pill = STATE_PILL[state]
  // A round whose first day is inside the three-day early window is already reaching members.
  const started = view.firstDate !== null && view.firstDate <= addDays(today, 3)

  return (
    <div className="card" style={{ marginBottom: '.8rem' }}>
      <div className="spread" style={{ marginBottom: '.6rem' }}>
        <div>
          <span
            className="round-chip"
            style={{ background: roundHex(round.colour) }}
            title={`${roundLabel(round.colour)} on the calendar`}
          />
          <strong>{view.name}</strong> <span className={`pill ${pill.cls}`}>{pill.label}</span>
          <div className="muted" style={{ fontSize: '.82rem' }}>
            {books.length} book{books.length === 1 ? '' : 's'} · {view.dayCount} day
            {view.dayCount === 1 ? '' : 's'}
            {view.firstDate && view.lastDate && (
              <>
                {' · '}
                {prettyDate(view.firstDate)} to {prettyDate(view.lastDate)}
                {state === 'scheduled' &&
                  (started ? ' · running now' : ` · starts ${relativeDay(view.firstDate, today)}`)}
              </>
            )}
          </div>
          {state === 'prepared' && view.missing > 0 && (
            <div className="problem" style={{ fontSize: '.8rem' }}>
              {view.missing} day{view.missing === 1 ? ' is' : 's are'} missing English or Amharic text
            </div>
          )}
        </div>
        <div className="row">
          {state === 'prepared' && (
            <>
              <button className="primary small" disabled={busy || view.dayCount === 0} onClick={onSchedule}>
                Add to schedule
              </button>
              <button className="small" onClick={onAddBook}>
                {addingBook ? 'Cancel' : 'Add book'}
              </button>
              <button className="small" onClick={onEdit}>
                {editing ? 'Cancel' : 'Edit'}
              </button>
              <button className="small" onClick={onDelete}>
                Delete
              </button>
            </>
          )}
          {state === 'scheduled' && (
            <>
              <button className="small" onClick={onEdit}>
                {editing ? 'Cancel' : 'Edit'}
              </button>
              {!started && (
                <button className="small" disabled={busy} onClick={onRemove}>
                  Take out of schedule
                </button>
              )}
            </>
          )}
          {(state === 'finished' || state === 'hidden') && (
            <button className="primary small" disabled={busy} onClick={onRunAgain}>
              {busy ? 'Copying…' : 'Run again'}
            </button>
          )}
        </div>
      </div>

      {editing && <EditRoundForm round={round} takenColours={takenColours} onDone={onSaved} />}
      {addingBook && (
        <AddBookForm
          profile={profile}
          roundId={round.id}
          nextSequence={Math.max(0, ...books.map((b) => b.sequence)) + 1}
          onDone={onSaved}
        />
      )}

      {books.length === 0 ? (
        <p className="muted" style={{ margin: 0, fontSize: '.85rem' }}>
          No books yet. Add one to start writing.
        </p>
      ) : (
        <table>
          <thead>
            <tr>
              <th style={{ width: '2rem' }}>#</th>
              <th>Book</th>
              <th style={{ width: '11rem' }}>Days</th>
            </tr>
          </thead>
          <tbody>
            {books.map((book) => {
              const tally = view.perBook.get(book.id) ?? { days: 0, missing: 0 }
              return (
                <tr key={book.id}>
                  <td className="muted">{book.sequence}</td>
                  <td>
                    <Link href={`/books/${book.id}`}>{cleanTitle(book.title_en) || '(untitled)'}</Link>{' '}
                    {book.status === 'archived' && <span className="pill archived">Hidden</span>}
                    <div className="muted" lang="am" style={{ fontSize: '.85rem' }}>
                      {cleanTitle(book.title_am)}
                    </div>
                  </td>
                  <td>
                    {tally.days}
                    {tally.missing > 0 && (
                      <div className="problem" style={{ fontSize: '.75rem' }}>
                        {tally.missing} missing text
                      </div>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
    </div>
  )
}

function addDays(iso: string, n: number): string {
  const d = new Date(`${iso}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

/**
 * Adding to the schedule is the one step that puts a round in front of members, so this is where
 * mistakes are caught: missing translations are named before, not found by a member after.
 */
function ScheduleModal({
  view, today, lastScheduled, onCancel, onConfirm,
}: {
  view: RoundView
  today: string
  lastScheduled: string | null
  onCancel: () => void
  onConfirm: (options: { startNotBefore: string | null; gapDays: number }) => Promise<string | null>
}) {
  const [mode, setMode] = useState<'after' | 'date'>('after')
  const [date, setDate] = useState(addDays(today, 7))
  const [gap, setGap] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const straightAfter = lastScheduled ? dayAfter(lastScheduled)! : addDays(today, 1)
  const start =
    mode === 'date' ? (date > straightAfter ? date : straightAfter) : addDays(straightAfter, gap)
  const end = addDays(start, Math.max(0, view.dayCount - 1))

  const submit = async () => {
    setBusy(true)
    setError(null)
    const message = await onConfirm({
      startNotBefore: mode === 'date' ? date : null,
      gapDays: mode === 'after' ? gap : 0,
    })
    setBusy(false)
    if (message) setError(message)
  }

  return (
    <Modal title="Add to schedule" onClose={onCancel} width={500}>
      <div className="stack">
        <p style={{ margin: 0 }}>
          <strong>{view.name}</strong>
          <br />
          <span className="muted">
            {view.dayCount} day{view.dayCount === 1 ? '' : 's'}, one each day including Sundays.
          </span>
        </p>

        {view.missing > 0 && (
          <div className="card" style={{ borderColor: 'var(--warn-line)', background: 'var(--warn-tint)' }}>
            <strong>
              {view.missing} day{view.missing === 1 ? ' is' : 's are'} missing English or Amharic text.
            </strong>
            <div className="muted" style={{ fontSize: '.82rem' }}>
              You can still add it and finish writing later, but members will see the gap if a day
              arrives before it is filled in.
            </div>
          </div>
        )}

        <div className="stack" style={{ gap: '.5rem' }}>
          <label className="choice">
            <input type="radio" checked={mode === 'after'} onChange={() => setMode('after')} />
            <span>
              Straight after the last scheduled day
              {lastScheduled ? <span className="muted"> ({prettyDate(lastScheduled)})</span> : null}
            </span>
          </label>
          {mode === 'after' && (
            <label style={{ marginLeft: 24, maxWidth: '14rem' }}>
              Leave a break of (days)
              <input
                type="number"
                min={0}
                value={gap}
                onChange={(e) => setGap(Math.max(0, Number(e.target.value)))}
              />
            </label>
          )}
          <label className="choice">
            <input type="radio" checked={mode === 'date'} onChange={() => setMode('date')} />
            <span>Not before a date I choose</span>
          </label>
          {mode === 'date' && (
            <label style={{ marginLeft: 24, maxWidth: '14rem' }}>
              Start date
              <input type="date" min={addDays(today, 1)} value={date} onChange={(e) => setDate(e.target.value)} />
            </label>
          )}
        </div>

        <p className="muted" style={{ margin: 0 }}>
          It will run <strong>{prettyDate(start)}</strong> to <strong>{prettyDate(end)}</strong>.
        </p>

        {error && <p className="problem" style={{ margin: 0 }}>{error}</p>}
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button onClick={onCancel} disabled={busy}>Cancel</button>
          <button className="primary" disabled={busy} onClick={() => void submit()}>
            {busy ? 'Adding…' : 'Add to schedule'}
          </button>
        </div>
      </div>
    </Modal>
  )
}

function Colours({
  value, onChange, taken, current,
}: {
  value: RoundColour
  onChange: (c: RoundColour) => void
  taken: string[]
  current?: string
}) {
  return (
    <div>
      <label style={{ marginBottom: 6 }}>Colour on the calendar</label>
      <div className="swatches">
        {ROUND_COLOURS.map((c) => {
          const used = taken.includes(c.key) && c.key !== current
          return (
            <button
              key={c.key}
              type="button"
              className={`swatch${value === c.key ? ' is-on' : ''}`}
              style={{ background: c.hex }}
              onClick={() => onChange(c.key)}
              aria-pressed={value === c.key}
              aria-label={c.label}
              title={used ? `${c.label} — already used by another round` : c.label}
            >
              {used && <i className="taken" />}
            </button>
          )
        })}
      </div>
    </div>
  )
}

function EditRoundForm({
  round, takenColours, onDone,
}: {
  round: RoundRow
  takenColours: string[]
  onDone: () => Promise<void>
}) {
  const [verseEn, setVerseEn] = useState(round.main_verse_en)
  const [verseAm, setVerseAm] = useState(round.main_verse_am)
  const [colour, setColour] = useState<RoundColour>(round.colour as RoundColour)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError(null)
    const { error: updateError } = await db
      .from('rounds')
      .update({ main_verse_en: verseEn, main_verse_am: verseAm, colour })
      .eq('id', round.id)
    setBusy(false)
    if (updateError) {
      setError(explain(updateError))
      return
    }
    await onDone()
  }

  return (
    <form className="card stack" style={{ marginBottom: '.8rem', background: 'var(--surface-2)' }} onSubmit={submit}>
      <strong style={{ fontSize: '.9rem' }}>Edit round</strong>
      <Colours value={colour} onChange={setColour} taken={takenColours} current={round.colour} />
      <div className="bilingual">
        <label>
          Main verse (English)
          <textarea value={verseEn} onChange={(e) => setVerseEn(e.target.value)} />
        </label>
        <label>
          ዋና ጥቅስ (አማርኛ)
          <textarea lang="am" value={verseAm} onChange={(e) => setVerseAm(e.target.value)} />
        </label>
      </div>
      {error && <p className="problem">{error}</p>}
      <div className="row">
        <button className="primary" type="submit" disabled={busy}>
          {busy ? 'Saving…' : 'Save'}
        </button>
      </div>
    </form>
  )
}

function AddBookForm({
  profile, roundId, nextSequence, onDone,
}: {
  profile: AdminProfile
  roundId: string
  nextSequence: number
  onDone: () => Promise<void>
}) {
  const [titleEn, setTitleEn] = useState('')
  const [titleAm, setTitleAm] = useState('')
  const [days, setDays] = useState(10)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError(null)
    const message = await createBook(profile, roundId, nextSequence, titleEn, titleAm, days)
    setBusy(false)
    if (message) {
      setError(message)
      return
    }
    await onDone()
  }

  return (
    <form className="card stack" style={{ marginBottom: '.8rem', background: 'var(--surface-2)' }} onSubmit={submit}>
      <strong style={{ fontSize: '.9rem' }}>New book</strong>
      <div className="bilingual">
        <label>
          Title (English)
          <input value={titleEn} onChange={(e) => setTitleEn(e.target.value)} required />
        </label>
        <label>
          ርዕስ (አማርኛ)
          <input lang="am" value={titleAm} onChange={(e) => setTitleAm(e.target.value)} required />
        </label>
      </div>
      <label style={{ maxWidth: '10rem' }}>
        How many days?
        <input type="number" min={1} max={120} value={days} onChange={(e) => setDays(Number(e.target.value))} />
      </label>
      {error && <p className="problem">{error}</p>}
      <div className="row">
        <button className="primary" type="submit" disabled={busy}>
          {busy ? 'Creating…' : 'Create book'}
        </button>
        <span className="muted" style={{ fontSize: '.8rem' }}>
          Empty days are created for you to fill in.
        </span>
      </div>
    </form>
  )
}

/** A book and its blank days. The ministry's own "BOOK 01" naming is kept so a later import matches. */
async function createBook(
  profile: AdminProfile,
  roundId: string,
  sequence: number,
  titleEn: string,
  titleAm: string,
  days: number,
): Promise<string | null> {
  const { data: book, error } = await db
    .from('books')
    .insert({
      church_id: profile.church_id,
      round_id: roundId,
      sequence,
      source_id: `BOOK ${String(sequence).padStart(2, '0')}`,
      title_en: titleEn,
      title_am: titleAm,
      status: 'draft',
    })
    .select('id')
    .single()
  if (error) return explain(error)

  const count = Math.max(1, Math.min(120, Math.round(days) || 1))
  const { error: dayError } = await db.from('devotion_days').insert(
    Array.from({ length: count }, (_, i) => ({
      church_id: profile.church_id,
      book_id: (book as { id: string }).id,
      day_number: i + 1,
      kind: 'devotion',
      status: 'draft',
    })),
  )
  return explain(dayError)
}

interface BookDraft {
  titleEn: string
  titleAm: string
  days: number
}

/** Name the books and say how many days each has. Everything else is worked out. */
function NewRoundForm({
  profile, existingCodes, takenColours, onDone,
}: {
  profile: AdminProfile
  existingCodes: string[]
  takenColours: string[]
  onDone: () => Promise<void>
}) {
  const [books, setBooks] = useState<BookDraft[]>([{ titleEn: '', titleAm: '', days: 10 }])
  const [colour, setColour] = useState<RoundColour>(suggestColour(takenColours))
  const [verseEn, setVerseEn] = useState('')
  const [verseAm, setVerseAm] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const patch = (i: number, change: Partial<BookDraft>) =>
    setBooks((prev) => prev.map((b, j) => (j === i ? { ...b, ...change } : b)))

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError(null)

    // The phase is a label the ministry's files carry; a hand-made round joins the latest one.
    let { data: phase } = await db
      .from('phases')
      .select('id, code')
      .order('code', { ascending: false })
      .limit(1)
      .maybeSingle()
    if (!phase) {
      const created = await db
        .from('phases')
        .insert({ church_id: profile.church_id, ministry_id: profile.ministry_id, code: '01' })
        .select('id, code')
        .single()
      if (created.error) {
        setBusy(false)
        setError(explain(created.error))
        return
      }
      phase = created.data
    }
    const phaseRow = phase as { id: string; code: string }

    const next = Math.max(0, ...existingCodes.map((c) => Number(c) || 0)) + 1
    const today = new Date().toISOString().slice(0, 10)
    const { data: round, error: roundError } = await db
      .from('rounds')
      .insert({
        church_id: profile.church_id,
        ministry_id: profile.ministry_id,
        phase_id: phaseRow.id,
        phase_code: phaseRow.code,
        round_code: String(next).padStart(2, '0'),
        main_verse_en: verseEn,
        main_verse_am: verseAm,
        starts_on: today,
        colour,
        status: 'draft',
      })
      .select('id')
      .single()
    if (roundError) {
      setBusy(false)
      setError(explain(roundError))
      return
    }

    for (const [i, book] of books.entries()) {
      const message = await createBook(
        profile, (round as { id: string }).id, i + 1, book.titleEn, book.titleAm, book.days,
      )
      if (message) {
        setBusy(false)
        setError(message)
        return
      }
    }

    setBusy(false)
    await onDone()
  }

  return (
    <form className="card stack" style={{ marginBottom: '1.25rem' }} onSubmit={submit}>
      <strong>New round</strong>
      {books.map((book, i) => (
        <div key={i} className="stack" style={{ gap: '.5rem' }}>
          <div className="bilingual">
            <label>
              Book {i + 1} title (English)
              <input value={book.titleEn} onChange={(e) => patch(i, { titleEn: e.target.value })} required />
            </label>
            <label>
              ርዕስ (አማርኛ)
              <input lang="am" value={book.titleAm} onChange={(e) => patch(i, { titleAm: e.target.value })} required />
            </label>
          </div>
          <div className="row" style={{ alignItems: 'end', gap: '1rem' }}>
            <label style={{ maxWidth: '10rem' }}>
              Days
              <input
                type="number"
                min={1}
                max={120}
                value={book.days}
                onChange={(e) => patch(i, { days: Number(e.target.value) })}
              />
            </label>
            {books.length > 1 && (
              <button type="button" className="small" onClick={() => setBooks((p) => p.filter((_, j) => j !== i))}>
                Remove this book
              </button>
            )}
          </div>
        </div>
      ))}
      <div>
        <button type="button" className="small" onClick={() => setBooks((p) => [...p, { titleEn: '', titleAm: '', days: 10 }])}>
          Add another book
        </button>
      </div>

      <Colours value={colour} onChange={setColour} taken={takenColours} />

      <div className="bilingual">
        <label>
          Main verse (English, optional)
          <textarea value={verseEn} onChange={(e) => setVerseEn(e.target.value)} />
        </label>
        <label>
          ዋና ጥቅስ (አማርኛ)
          <textarea lang="am" value={verseAm} onChange={(e) => setVerseAm(e.target.value)} />
        </label>
      </div>

      {error && <p className="problem">{error}</p>}
      <div className="row">
        <button className="primary" type="submit" disabled={busy}>
          {busy ? 'Creating…' : 'Create round'}
        </button>
        <span className="muted" style={{ fontSize: '.8rem' }}>
          Empty days are created for you to fill in, then add the round to the schedule.
        </span>
      </div>
    </form>
  )
}
