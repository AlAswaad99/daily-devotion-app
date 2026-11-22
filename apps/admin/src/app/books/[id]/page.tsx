'use client'

import Link from 'next/link'
import { use, useCallback, useEffect, useState } from 'react'
import { db } from '../../../lib/db'
import { useSession, type AdminProfile } from '../../../lib/session'
import { RequireAdmin } from '../../../components/RequireAdmin'
import { ConfirmModal } from '../../../components/ConfirmModal'
import { prettyDate } from '../../../lib/dates'
import { explain, isIncomplete } from '../../../lib/rounds'

interface DayRow {
  id: string
  day_number: number
  kind: 'devotion' | 'summary'
  topic_en: string
  topic_am: string
  purpose_en: string
  purpose_am: string
  scheduled_date: string | null
}

interface BookInfo {
  id: string
  round_id: string
  church_id: string
  title_en: string
  title_am: string
}

async function fetchBook(bookId: string) {
  const [{ data: book }, { data: rows }] = await Promise.all([
    db.from('books').select('id, round_id, church_id, title_en, title_am').eq('id', bookId).maybeSingle(),
    db
      .from('devotion_days')
      .select('id, day_number, kind, topic_en, topic_am, purpose_en, purpose_am, scheduled_date')
      .eq('book_id', bookId)
      .order('day_number'),
  ])

  return {
    book: (book as BookInfo | null) ?? null,
    days: (rows as DayRow[] | null) ?? [],
  }
}

export default function BookDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  return (
    <RequireAdmin>
      <BookDetailInner bookId={id} />
    </RequireAdmin>
  )
}

function BookDetailInner({ bookId }: { bookId: string }) {
  const { profile } = useSession()
  const [book, setBook] = useState<BookInfo | null>(null)
  const [days, setDays] = useState<DayRow[]>([])
  const [adding, setAdding] = useState(false)
  const [deleting, setDeleting] = useState<DayRow | null>(null)

  const refresh = useCallback(async () => {
    const data = await fetchBook(bookId)
    setBook(data.book)
    setDays(data.days)
  }, [bookId])

  useEffect(() => {
    let cancelled = false
    void (async () => {
      const data = await fetchBook(bookId)
      if (!cancelled) {
        setBook(data.book)
        setDays(data.days)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [bookId])

  if (!book) return <p className="muted">Loading…</p>

  const dated = days.filter((d) => d.scheduled_date).length
  const incomplete = days.filter((d) => isIncomplete(d)).length

  return (
    <>
      <div className="page-head">
        <div className="spread">
          <div>
            <h2>{book.title_en || '(untitled book)'}</h2>
            <p className="sub" lang="am">
              {book.title_am}
            </p>
            <div className="muted" style={{ fontSize: '.82rem', marginTop: '.4rem' }}>
              {days.length} day{days.length === 1 ? '' : 's'}
              {dated === 0 ? ' · not in the schedule yet' : ` · ${prettyDate(firstDate(days)!)} to ${prettyDate(lastDate(days)!)}`}
              {incomplete > 0 && <span className="problem"> · {incomplete} missing English or Amharic text</span>}
            </div>
          </div>
          <div className="row">
            <Link href="/books" className="button">
              ← Studies
            </Link>
            <button className="primary" onClick={() => setAdding((v) => !v)}>
              {adding ? 'Cancel' : 'Add day'}
            </button>
          </div>
        </div>
      </div>

      {adding && profile && (
        <NewDayForm
          profile={profile}
          bookId={bookId}
          nextNumber={Math.max(0, ...days.map((d) => d.day_number)) + 1}
          onDone={async () => {
            setAdding(false)
            await refresh()
          }}
        />
      )}

      {days.length === 0 ? (
        <div className="card">
          <strong>No days yet</strong>
          <p className="sub" style={{ margin: '.3rem 0 0' }}>
            Add them one at a time, or{' '}
            <Link href="/books/import">import a file</Link>.
          </p>
        </div>
      ) : (
        <table>
          <thead>
            <tr>
              <th style={{ width: '3rem' }}>Day</th>
              <th>Topic</th>
              <th style={{ width: '14rem' }}>Date</th>
              <th style={{ width: '6rem' }} />
            </tr>
          </thead>
          <tbody>
            {days.map((day) => (
              <tr key={day.id}>
                <td className="muted">{day.kind === 'summary' ? '★' : day.day_number}</td>
                <td>
                  <Link href={`/days/${day.id}`}>{day.topic_en || '(not written yet)'}</Link>
                  <div className="muted" lang="am" style={{ fontSize: '.85rem' }}>
                    {day.topic_am}
                  </div>
                  {isIncomplete(day) && (
                    <div className="problem" style={{ fontSize: '.78rem' }}>
                      Missing English or Amharic text
                    </div>
                  )}
                </td>
                <td>
                  {day.scheduled_date ? (
                    prettyDate(day.scheduled_date)
                  ) : (
                    <span className="muted">Set when the round is added to the schedule</span>
                  )}
                </td>
                <td>
                  <div className="row" style={{ justifyContent: 'flex-end' }}>
                    <button className="small" onClick={() => setDeleting(day)}>
                      Delete
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {deleting && (
        <ConfirmModal
          title="Delete this day"
          body={`Delete day ${deleting.day_number}${deleting.topic_en ? ` (“${deleting.topic_en}”)` : ''}? If anyone has already read it, it can’t be deleted.`}
          confirmLabel="Delete day"
          tone="danger"
          onCancel={() => setDeleting(null)}
          onConfirm={async () => {
            const { error } = await db.from('devotion_days').delete().eq('id', deleting.id)
            if (error) return explain(error)
            // If this round is already in the schedule, the days after it close up.
            await db.rpc('refresh_schedule')
            setDeleting(null)
            await refresh()
            return null
          }}
        />
      )}
    </>
  )
}

const firstDate = (days: DayRow[]) =>
  days.map((d) => d.scheduled_date).filter((d): d is string => Boolean(d)).sort()[0]
const lastDate = (days: DayRow[]) =>
  days.map((d) => d.scheduled_date).filter((d): d is string => Boolean(d)).sort().at(-1)

function NewDayForm({
  profile, bookId, nextNumber, onDone,
}: {
  profile: AdminProfile
  bookId: string
  nextNumber: number
  onDone: () => Promise<void>
}) {
  const [summary, setSummary] = useState(false)
  const [topicEn, setTopicEn] = useState('')
  const [topicAm, setTopicAm] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError(null)

    const { error: insertError } = await db.from('devotion_days').insert({
      church_id: profile.church_id,
      book_id: bookId,
      day_number: nextNumber,
      kind: summary ? 'summary' : 'devotion',
      topic_en: topicEn,
      topic_am: topicAm,
      status: 'draft',
    })

    if (insertError) {
      setBusy(false)
      setError(explain(insertError))
      return
    }
    // A day added to a round that is already in the schedule goes live with it and gets its date.
    await db.rpc('refresh_schedule')
    setBusy(false)
    await onDone()
  }

  return (
    <form className="card stack" style={{ marginBottom: '1.25rem' }} onSubmit={submit}>
      <strong>New day</strong>
      <div className="bilingual">
        <label>
          Topic (English)
          <input value={topicEn} onChange={(e) => setTopicEn(e.target.value)} required />
        </label>
        <label>
          ርዕስ (አማርኛ)
          <input lang="am" value={topicAm} onChange={(e) => setTopicAm(e.target.value)} required />
        </label>
      </div>
      <label className="choice">
        <input type="checkbox" checked={summary} onChange={(e) => setSummary(e.target.checked)} />
        <span>This is the book’s closing-questions day</span>
      </label>
      {error && <p className="problem">{error}</p>}
      <div className="row">
        <button className="primary" type="submit" disabled={busy}>
          {busy ? 'Adding…' : 'Add day'}
        </button>
        <span className="muted" style={{ fontSize: '.8rem' }}>
          The reading, prayer and scripture are written on the day itself.
        </span>
      </div>
    </form>
  )
}
