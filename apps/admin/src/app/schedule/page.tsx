'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { ethiopicMonthDays, monthName, PAGUME, toEthiopic } from '@abide/domain'
import { db } from '../../lib/db'
import { useSession } from '../../lib/session'
import { RequireAdmin } from '../../components/RequireAdmin'
import { ConfirmModal } from '../../components/ConfirmModal'
import { Modal } from '../../components/Modal'
import { Icon } from '../../components/Icon'
import { DayDrawer, type DrawerTarget } from '../../components/DayDrawer'
import { useToast } from '../../components/Toast'
import { roundHex } from '../../lib/round-colours'
import { daysBetween, prettyDate, relativeDay } from '../../lib/dates'
import { moveRound, roundName, roundState, setRoundTiming, unscheduleRound } from '../../lib/rounds'

interface ScheduledDay {
  id: string
  book_id: string
  day_number: number
  kind: 'devotion' | 'summary'
  topic_en: string
  scheduled_date: string | null
}

interface BookMeta {
  id: string
  title_en: string
  round_id: string
  status: string
}

interface RoundMeta {
  id: string
  church_id: string
  round_code: string
  run_number: number
  colour: string
  status: 'draft' | 'published' | 'archived'
  queue_position: number | null
  gap_days: number
  start_not_before: string | null
}

async function fetchSchedule() {
  const [{ data: rows }, { data: bookRows }, { data: today }, { data: roundRows }] = await Promise.all([
    db
      .from('devotion_days')
      .select('id, book_id, day_number, kind, topic_en, scheduled_date')
      .not('scheduled_date', 'is', null)
      .order('scheduled_date'),
    db.from('books').select('id, title_en, round_id, status').order('sequence'),
    db.rpc('ministry_today'),
    db
      .from('rounds')
      .select('id, church_id, round_code, run_number, colour, status, queue_position, gap_days, start_not_before')
      .order('round_code'),
  ])

  return {
    days: (rows as ScheduledDay[] | null) ?? [],
    books: (bookRows as BookMeta[] | null) ?? [],
    today: (today as string | null) ?? new Date().toISOString().slice(0, 10),
    rounds: (roundRows as RoundMeta[] | null) ?? [],
  }
}

const WEEKDAY = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa']
const weekdayOf = (iso: string) => WEEKDAY[new Date(`${iso}T00:00:00Z`).getUTCDay()] ?? ''

/**
 * The schedule is a queue of rounds.
 *
 * Each round's days are dated back to back, starting the day after the round before it, and the
 * dates are worked out for you — move a round, take one out, or leave a break, and everything after
 * it adjusts. Add rounds from Studies. Below the queue, the calendar shows what each date holds.
 */
export default function Schedule() {
  return (
    <RequireAdmin>
      <ScheduleInner />
    </RequireAdmin>
  )
}

function ScheduleInner() {
  const { profile } = useSession()
  const { push } = useToast()
  const [data, setData] = useState<Awaited<ReturnType<typeof fetchSchedule>> | null>(null)
  const [month, setMonth] = useState<{ year: number; month: number } | null>(null)
  const [preview, setPreview] = useState<DrawerTarget | null>(null)
  const [removing, setRemoving] = useState<RoundMeta | null>(null)
  const [timing, setTiming] = useState<RoundMeta | null>(null)
  const [busy, setBusy] = useState(false)

  const refresh = useCallback(async () => setData(await fetchSchedule()), [])

  useEffect(() => {
    let cancelled = false
    void (async () => {
      const next = await fetchSchedule()
      if (cancelled) return
      setData(next)
      const ec = toEthiopic(next.today)
      setMonth({ year: ec.year, month: ec.month })
    })()
    return () => {
      cancelled = true
    }
  }, [])

  const byDate = useMemo(() => {
    const map = new Map<string, ScheduledDay>()
    for (const day of data?.days ?? []) if (day.scheduled_date) map.set(day.scheduled_date, day)
    return map
  }, [data])

  if (!data || !month || !profile) return <p className="muted">Loading…</p>

  const { days, books, today, rounds } = data
  const bookById = new Map(books.map((b) => [b.id, b]))
  const roundById = new Map(rounds.map((r) => [r.id, r]))
  const roundOfBook = (bookId: string) => {
    const book = bookById.get(bookId)
    return book ? roundById.get(book.round_id) : undefined
  }

  // Per round: its books, first and last date.
  const spans = new Map<string, { first: string; last: string }>()
  for (const day of days) {
    const round = roundOfBook(day.book_id)
    if (!round || !day.scheduled_date) continue
    const span = spans.get(round.id)
    if (!span) spans.set(round.id, { first: day.scheduled_date, last: day.scheduled_date })
    else {
      if (day.scheduled_date < span.first) span.first = day.scheduled_date
      if (day.scheduled_date > span.last) span.last = day.scheduled_date
    }
  }
  const nameOf = (round: RoundMeta) =>
    roundName(round, books.filter((b) => b.round_id === round.id && b.status !== 'archived').map((b) => b.title_en))

  const inSchedule = rounds
    .filter((r) => r.status === 'published' && spans.has(r.id))
    .map((r) => ({ round: r, span: spans.get(r.id)!, state: roundState({ status: r.status, queue_position: r.queue_position, lastDate: spans.get(r.id)!.last }, today) }))
    .sort((a, b) => a.span.first.localeCompare(b.span.first))
  const coming = inSchedule.filter((r) => r.state === 'scheduled')

  const lastDay = days.at(-1)?.scheduled_date ?? null
  const daysLeft = lastDay ? Math.max(0, daysBetween(today, lastDay)) : 0
  const queued = coming.filter((r) => r.round.queue_position !== null)
  // A round whose first day is within the early-arrival window is already reaching members.
  const isStarted = (first: string) => first <= addDays(today, 3)

  const act = async (work: () => Promise<string | null>, success: string) => {
    setBusy(true)
    const message = await work()
    if (message) {
      setBusy(false)
      push('error', message)
      return
    }
    push('success', success)
    // Stay busy until the page shows the result, so nobody clicks again on the old order.
    await refresh()
    setBusy(false)
  }

  const monthCells = ethiopicMonthDays(month.year, month.month)
  const goMonth = (delta: -1 | 1) =>
    setMonth((m) => {
      if (!m) return m
      if (delta === -1) {
        return m.month === 1 ? { year: m.year - 1, month: PAGUME } : { ...m, month: m.month - 1 }
      }
      return m.month === PAGUME ? { year: m.year + 1, month: 1 } : { ...m, month: m.month + 1 }
    })

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Schedule</h1>
          <p className="page-sub">
            Rounds run one after another, one day each, including Sundays. Dates are worked out for
            you — add or take out a round and the rest move to fit.
          </p>
        </div>
        <div className="head-actions">
          <Link href="/books" className="button">
            <Icon name="library" size={14} /> Studies
          </Link>
        </div>
      </div>

      <section className="card" style={{ marginBottom: 14 }}>
        <div className="card-head">
          <h2 className="card-title">Coming up</h2>
          {lastDay && daysLeft <= 7 && (
            <span className={`pill ${daysLeft <= 3 ? 'crit' : 'in_review'}`} style={{ marginLeft: 'auto' }}>
              <Icon name="alert" size={11} strokeWidth={2} /> {daysLeft} {daysLeft === 1 ? 'day' : 'days'} left
            </span>
          )}
        </div>
        <div className="card-body">
          <p style={{ margin: '0 0 12px' }}>
            {lastDay ? (
              <>
                The schedule runs until <strong>{prettyDate(lastDay)}</strong> — {daysLeft}{' '}
                {daysLeft === 1 ? 'day' : 'days'} from now.
              </>
            ) : (
              'Nothing is scheduled yet.'
            )}{' '}
            {(!lastDay || daysLeft <= 14) && (
              <Link href="/books">Add the next round from Studies →</Link>
            )}
          </p>

          {coming.length === 0 ? (
            <p className="muted" style={{ margin: 0 }}>
              Nothing is coming up. Members see “nothing scheduled” until a round is added.
            </p>
          ) : (
            <div className="stack" style={{ gap: 8 }}>
              {coming.map(({ round, span }) => {
                const started = isStarted(span.first)
                const position = round.queue_position
                const canMove = position !== null && !started
                return (
                  <div
                    key={round.id}
                    className="card"
                    style={{ padding: '10px 12px', display: 'flex', gap: 12, alignItems: 'center' }}
                  >
                    <span className="round-chip" style={{ background: roundHex(round.colour) }} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <strong>{nameOf(round)}</strong>
                      <div className="muted" style={{ fontSize: '.82rem' }}>
                        {prettyDate(span.first)} to {prettyDate(span.last)} ·{' '}
                        {started ? 'running now' : `starts ${relativeDay(span.first, today)}`}
                        {round.gap_days > 0 && ` · ${round.gap_days}-day break before`}
                      </div>
                    </div>
                    <div className="row">
                      <button
                        className="small"
                        aria-label="Move earlier"
                        disabled={busy || !canMove || position === null || position <= 1 || !queued.some((q) => q.round.queue_position === position - 1 && !isStarted(q.span.first))}
                        onClick={() => void act(() => moveRound(round.id, position! - 1), `${nameOf(round)} moved earlier.`)}
                      >
                        ↑
                      </button>
                      <button
                        className="small"
                        aria-label="Move later"
                        disabled={busy || !canMove || !queued.some((q) => q.round.queue_position === position! + 1)}
                        onClick={() => void act(() => moveRound(round.id, position! + 1), `${nameOf(round)} moved later.`)}
                      >
                        ↓
                      </button>
                      {!started && position !== null && (
                        <>
                          <button className="small" disabled={busy} onClick={() => setTiming(round)}>
                            Timing
                          </button>
                          <button className="small" disabled={busy} onClick={() => setRemoving(round)}>
                            Take out
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </section>

      <section className="card">
        <div className="card-head">
          <button className="small" onClick={() => goMonth(-1)} aria-label="Earlier month">
            <span style={{ transform: 'scaleX(-1)', display: 'flex' }}>
              <Icon name="chevron" size={12} strokeWidth={2} />
            </span>
          </button>
          <h2 className="card-title" style={{ margin: '0 2px' }}>
            {monthName(month.month, 'en')} {month.year}{' '}
            <span lang="am" className="faint" style={{ fontWeight: 400 }}>
              {monthName(month.month, 'am')}
            </span>
          </h2>
          <button className="small" onClick={() => goMonth(1)} aria-label="Later month">
            <Icon name="chevron" size={12} strokeWidth={2} />
          </button>
          <button
            className="small"
            style={{ marginLeft: 'auto' }}
            onClick={() => {
              const ec = toEthiopic(today)
              setMonth({ year: ec.year, month: ec.month })
            }}
          >
            Jump to today
          </button>
        </div>
        <div className="card-body">
          <div className="cal-grid">
            {monthCells.map((cell) => {
              const day = byDate.get(cell.iso)
              const book = day ? bookById.get(day.book_id) : undefined
              const round = day ? roundOfBook(day.book_id) : undefined
              const classes = [
                'cal-cell',
                round ? 'has-stripe' : '',
                !day ? 'is-empty' : '',
                cell.iso === today ? 'is-today' : '',
                day && cell.iso < today ? 'is-past' : '',
                preview?.iso === cell.iso ? 'is-selected' : '',
              ]
                .filter(Boolean)
                .join(' ')

              // The whole cell opens the preview — including empty dates, where "nothing is
              // scheduled here" is itself the answer a leader wants.
              return (
                <button
                  key={cell.iso}
                  type="button"
                  className={classes}
                  onClick={() =>
                    setPreview({
                      iso: cell.iso,
                      dayId: day?.id ?? null,
                      bookTitle: book?.title_en,
                      roundLabel: round ? nameOf(round) : undefined,
                      roundColour: round?.colour,
                    })
                  }
                >
                  {round && <span className="cal-stripe" style={{ background: roundHex(round.colour) }} />}
                  <div className="cal-top">
                    <span className="cal-num">{cell.ethiopicDay}</span>
                    <span className="cal-greg">
                      {weekdayOf(cell.iso)} {cell.iso.slice(5)}
                    </span>
                  </div>

                  {cell.iso === today && (
                    <span className="eyebrow" style={{ color: 'var(--accent)' }}>
                      Today
                    </span>
                  )}

                  {day ? (
                    <>
                      <span className="cal-title">
                        {day.kind === 'summary' ? '★ ' : ''}
                        {day.topic_en || `Day ${day.day_number}`}
                      </span>
                      <span className="cal-book">{book?.title_en}</span>
                    </>
                  ) : (
                    <span className="faint" style={{ fontSize: 11, margin: 'auto 0' }}>
                      Nothing today
                    </span>
                  )}
                </button>
              )
            })}
          </div>
          <p className="faint" style={{ fontSize: 11, margin: '12px 0 0' }}>
            Tap any date to see what members read that day. Each round has its own colour down the
            side of its days; change it from Studies.
          </p>
        </div>
      </section>

      {preview && <DayDrawer target={preview} onClose={() => setPreview(null)} />}

      {removing && (
        <ConfirmModal
          title="Take out of the schedule"
          body={
            <>
              {nameOf(removing)} goes back to “Being prepared” and its days lose their dates. Rounds
              after it move up to fill the gap.
            </>
          }
          confirmLabel="Take out"
          onCancel={() => setRemoving(null)}
          onConfirm={async () => {
            const message = await unscheduleRound(removing, profile.id)
            if (message) return message
            setRemoving(null)
            push('success', `${nameOf(removing)} is back under “Being prepared”.`)
            await refresh()
            return null
          }}
        />
      )}

      {timing && (
        <TimingModal
          round={timing}
          today={today}
          onCancel={() => setTiming(null)}
          onSave={async (gap, notBefore) => {
            const message = await setRoundTiming(timing.id, gap, notBefore)
            if (message) return message
            setTiming(null)
            push('success', 'Timing updated — dates have been recalculated.')
            await refresh()
            return null
          }}
        />
      )}
    </>
  )
}

function addDays(iso: string, n: number): string {
  const d = new Date(`${iso}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

function TimingModal({
  round, today, onCancel, onSave,
}: {
  round: RoundMeta
  today: string
  onCancel: () => void
  onSave: (gap: number, notBefore: string | null) => Promise<string | null>
}) {
  const [gap, setGap] = useState(round.gap_days)
  const [notBefore, setNotBefore] = useState(round.start_not_before ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  return (
    <Modal title="When this round starts" onClose={onCancel}>
      <div className="stack">
        <p className="muted" style={{ margin: 0 }}>
          By default a round starts the day after the one before it. You can leave a break, or say it
          must not start before a date.
        </p>
        <label style={{ maxWidth: '14rem' }}>
          Break before it (days)
          <input type="number" min={0} value={gap} onChange={(e) => setGap(Math.max(0, Number(e.target.value)))} />
        </label>
        <label style={{ maxWidth: '14rem' }}>
          Not before (optional)
          <input type="date" min={addDays(today, 1)} value={notBefore} onChange={(e) => setNotBefore(e.target.value)} />
        </label>
        {error && <p className="problem" style={{ margin: 0 }}>{error}</p>}
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button onClick={onCancel} disabled={busy}>Cancel</button>
          <button
            className="primary"
            disabled={busy}
            onClick={async () => {
              setBusy(true)
              setError(null)
              const message = await onSave(gap, notBefore || null)
              setBusy(false)
              if (message) setError(message)
            }}
          >
            {busy ? 'Saving…' : 'Save'}
          </button>
        </div>
      </div>
    </Modal>
  )
}
