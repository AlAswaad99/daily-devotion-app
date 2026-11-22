'use client'

import Link from 'next/link'
import { useState } from 'react'
import { normalise, prepareBundle, type ContentIssue, type PreparedBook, type SourceBundle } from '@abide/content'
import { db, recordRevision } from '../../../lib/db'
import { useSession } from '../../../lib/session'
import { RequireAdmin } from '../../../components/RequireAdmin'
import { explain, scheduleRound } from '../../../lib/rounds'
import { prettyDate } from '../../../lib/dates'
import { suggestColour } from '../../../lib/round-colours'

/**
 * Three steps: choose the file, check it, add it.
 *
 * The parser is the same package the command-line importer uses, so the check shown here is exactly
 * what the import will write. Nothing is saved until the last step, and what is saved arrives as a new
 * round that is *being prepared* — it only reaches members when it is added to the schedule, and its
 * dates are worked out then, not here.
 */
export default function Import() {
  return (
    <RequireAdmin>
      <ImportInner />
    </RequireAdmin>
  )
}

interface Preview {
  books: PreparedBook[]
  issues: ContentIssue[]
}

type EditableField = 'verses' | 'key_verses' | 'cross_references'

const FIELD_LABEL: Record<ContentIssue['field'], string> = {
  verses: 'Passage',
  key_verses: 'Key verses',
  cross_references: 'Related verses',
  topic: 'Topic',
}

/** One row of the correction table: every issue that shares the same field. */
interface IssueGroup {
  key: string
  book: string
  day: number
  field: ContentIssue['field']
  raw: string
  problems: ContentIssue[]
}

function groupIssues(issues: ContentIssue[]): IssueGroup[] {
  const groups = new Map<string, IssueGroup>()
  for (const issue of issues) {
    const key = `${issue.book}#${issue.day}#${issue.field}`
    const existing = groups.get(key)
    if (existing) {
      existing.problems.push(issue)
      // `raw` reflects the field as it stands now, which may have changed since an earlier problem
      // in this group was recorded.
      existing.raw = issue.raw
    } else {
      groups.set(key, {
        key, book: issue.book, day: issue.day, field: issue.field, raw: issue.raw, problems: [issue],
      })
    }
  }
  return [...groups.values()]
}

function ImportInner() {
  const { profile } = useSession()
  const [preview, setPreview] = useState<Preview | null>(null)
  const [bundles, setBundles] = useState<SourceBundle[]>([])
  const [error, setError] = useState<string | null>(null)
  const [committing, setCommitting] = useState(false)
  const [created, setCreated] = useState<{ id: string; churchId: string; books: number; days: number } | null>(null)
  const [scheduling, setScheduling] = useState(false)
  const [scheduledAs, setScheduledAs] = useState<string | null>(null)

  const analyse = (parsed: SourceBundle[]) => {
    const books: PreparedBook[] = []
    const issues: ContentIssue[] = []
    let sequence = 0
    for (const bundle of parsed) {
      const prepared = prepareBundle(bundle, sequence)
      sequence += prepared.books.length
      books.push(...prepared.books)
      issues.push(...prepared.issues)
    }
    setPreview({ books, issues })
  }

  const onFiles = async (files: FileList | null) => {
    if (!files?.length) return
    setError(null)
    setCreated(null)
    setScheduledAs(null)
    try {
      const parsed: SourceBundle[] = []
      for (const file of Array.from(files)) {
        parsed.push(JSON.parse(await file.text()) as SourceBundle)
      }
      setBundles(parsed)
      analyse(parsed)
    } catch (e) {
      setPreview(null)
      setError(
        e instanceof SyntaxError
          ? 'That file could not be read. Please choose the study file the ministry sent (a .json file).'
          : e instanceof Error ? e.message : String(e),
      )
    }
  }

  /** Splice a corrected field back into the uploaded file and check it again. */
  const editField = (book: string, day: number, field: EditableField, value: string) => {
    const next = bundles.map((bundle) => ({
      ...bundle,
      books: bundle.books.map((b) =>
        b.book_id !== book
          ? b
          : {
              ...b,
              daily_devotions: b.daily_devotions.map((d) =>
                d.day !== day ? d : { ...d, [field]: value },
              ),
            },
      ),
    }))
    setBundles(next)
    analyse(next)
  }

  const commit = async () => {
    if (!preview || !profile) return
    setCommitting(true)
    setError(null)

    try {
      const metadata = bundles[0]!.devotional_metadata

      // The phase is a label the file carries; find it, or make it.
      let { data: phase } = await db
        .from('phases')
        .select('id, code')
        .eq('ministry_id', profile.ministry_id)
        .eq('code', metadata.phase)
        .maybeSingle()
      if (!phase) {
        const made = await db
          .from('phases')
          .insert({ church_id: profile.church_id, ministry_id: profile.ministry_id, code: metadata.phase })
          .select('id, code')
          .single()
        if (made.error) throw new Error(explain(made.error) ?? 'Could not create the phase.')
        phase = made.data
      }
      const phaseRow = phase as { id: string; code: string }

      // Keep the ministry's own round number when it is free; otherwise take the next one. Importing
      // the same file twice makes two rounds, never overwrites one.
      const { data: existing } = await db
        .from('rounds')
        .select('round_code, colour')
        .eq('ministry_id', profile.ministry_id)
        .eq('phase_code', phaseRow.code)
      const taken = ((existing as Array<{ round_code: string; colour: string }> | null) ?? [])
      const takenCodes = new Set(taken.map((r) => r.round_code))
      const fileCode = String(metadata.round)
      const nextFree = String(Math.max(0, ...taken.map((r) => Number(r.round_code) || 0)) + 1).padStart(2, '0')
      const roundCode = takenCodes.has(fileCode) ? nextFree : fileCode

      const { data: round, error: roundError } = await db
        .from('rounds')
        .insert({
          church_id: profile.church_id,
          ministry_id: profile.ministry_id,
          phase_id: phaseRow.id,
          phase_code: phaseRow.code,
          round_code: roundCode,
          main_verse_en: metadata.main_verse.en,
          main_verse_am: metadata.main_verse.am,
          // A placeholder: the real dates are worked out when the round is added to the schedule.
          starts_on: new Date().toISOString().slice(0, 10),
          colour: suggestColour(taken.map((r) => r.colour)),
          status: 'draft',
        })
        .select('id')
        .single()
      if (roundError) throw new Error(explain(roundError) ?? 'Could not create the round.')
      const roundId = (round as { id: string }).id

      let dayCount = 0
      for (const book of preview.books) {
        const { data: bookRow, error: bookError } = await db
          .from('books')
          .insert({
            church_id: profile.church_id,
            round_id: roundId,
            sequence: book.sequence,
            source_id: book.sourceId,
            title_en: book.titleEn,
            title_am: book.titleAm,
            status: 'draft',
          })
          .select('id')
          .single()
        if (bookError) throw new Error(explain(bookError) ?? 'Could not create a book.')
        const bookId = (bookRow as { id: string }).id

        const { error: dayError } = await db.from('devotion_days').insert(
          book.days.map((d) => ({
            church_id: profile.church_id,
            book_id: bookId,
            day_number: d.dayNumber,
            kind: d.kind,
            topic_en: d.topicEn,
            topic_am: d.topicAm,
            purpose_en: d.purposeEn,
            purpose_am: d.purposeAm,
            prayer_en: d.prayerEn,
            prayer_am: d.prayerAm,
            passage: d.passage,
            key_verses: d.keyVerses,
            cross_refs: d.crossRefs,
            passage_raw: d.passageRaw,
            key_verses_raw: d.keyVersesRaw,
            cross_refs_raw: d.crossRefsRaw,
            expected_seconds: d.expectedSeconds,
            status: 'draft',
          })),
        )
        if (dayError) throw new Error(explain(dayError) ?? 'Could not create the days.')
        dayCount += book.days.length

        if (book.summaryQuestions.length) {
          const { error: qError } = await db.from('summary_questions').insert(
            book.summaryQuestions.map((q) => ({
              church_id: profile.church_id,
              book_id: bookId,
              ordinal: q.ordinal,
              question_en: q.questionEn,
              question_am: q.questionAm,
            })),
          )
          if (qError) throw new Error(explain(qError) ?? 'Could not save the closing questions.')
        }

        await recordRevision({
          churchId: profile.church_id,
          entityType: 'book',
          entityId: bookId,
          status: 'draft',
          authorId: profile.id,
          payload: { imported: book.sourceId, days: book.days.length },
        })
      }

      setCreated({ id: roundId, churchId: profile.church_id, books: preview.books.length, days: dayCount })
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setCommitting(false)
    }
  }

  const addToSchedule = async () => {
    if (!created || !profile) return
    setScheduling(true)
    const result = await scheduleRound({ id: created.id, church_id: created.churchId }, profile.id)
    setScheduling(false)
    if (result.error) {
      setError(result.error)
      return
    }
    setScheduledAs(`${prettyDate(result.firstDate!)} to ${prettyDate(result.lastDate!)}`)
  }

  const issueGroups = preview ? groupIssues(preview.issues) : []
  const totalDays = preview?.books.reduce((n, b) => n + b.days.length, 0) ?? 0

  return (
    <>
      <div className="page-head">
        <div className="spread">
          <div>
            <h2>Import a study</h2>
            <p className="sub">
              Choose the file, check it, then add it. Nothing is saved until the last step.
            </p>
          </div>
          <Link href="/books" className="button">
            ← Studies
          </Link>
        </div>
      </div>

      {error && <p className="problem">{error}</p>}

      {created ? (
        <div className="card stack">
          <strong>
            {scheduledAs ? 'It’s in the schedule' : 'Imported — it’s being prepared'}
          </strong>
          <p className="muted" style={{ margin: 0 }}>
            {created.books} book{created.books === 1 ? '' : 's'} and {created.days} days.{' '}
            {scheduledAs
              ? `It runs ${scheduledAs}.`
              : 'Members can’t see it yet. Add it to the schedule when you are ready — its dates are worked out then.'}
          </p>
          <div className="row">
            {!scheduledAs && (
              <button className="primary" disabled={scheduling} onClick={() => void addToSchedule()}>
                {scheduling ? 'Adding…' : 'Add to schedule'}
              </button>
            )}
            <Link href="/books" className="button">
              Go to Studies
            </Link>
          </div>
        </div>
      ) : (
        <>
          <div className="card stack">
            <strong>1. Choose the file</strong>
            <label>
              The study file from the ministry (you can choose more than one)
              <input type="file" accept="application/json" multiple onChange={(e) => void onFiles(e.target.files)} />
            </label>
          </div>

          {preview && (
            <>
              <div className="card stack" style={{ marginTop: 14 }}>
                <strong>2. Check it</strong>
                <p style={{ margin: 0 }}>
                  {preview.books.length} book{preview.books.length === 1 ? '' : 's'}, {totalDays} days.{' '}
                  {issueGroups.length === 0 ? (
                    <span style={{ color: 'var(--good)' }}>Everything looks fine.</span>
                  ) : (
                    <span className="problem">
                      {issueGroups.length} verse{issueGroups.length === 1 ? '' : 's'} could use a look.
                      You can import anyway and fix them later.
                    </span>
                  )}
                </p>
                <ul className="muted" style={{ margin: 0, paddingLeft: '1.1rem' }}>
                  {preview.books.map((book) => (
                    <li key={book.sourceId}>
                      {book.titleEn}
                      {book.titleAm && (
                        <span lang="am"> · {book.titleAm}</span>
                      )}{' '}
                      — {book.days.length} days
                    </li>
                  ))}
                </ul>
              </div>

              {issueGroups.length > 0 && (
                <div className="card stack" style={{ marginTop: 14 }}>
                  <strong>Verses to look at</strong>
                  <table>
                    <thead>
                      <tr>
                        <th>Book</th>
                        <th>Day</th>
                        <th>What</th>
                        <th style={{ width: '18rem' }}>As written</th>
                        <th>What’s wrong</th>
                      </tr>
                    </thead>
                    <tbody>
                      {issueGroups.map((g) => (
                        <tr key={g.key}>
                          <td className="muted">{g.book}</td>
                          <td className="muted">{g.day}</td>
                          <td className="muted">{FIELD_LABEL[g.field]}</td>
                          <td>
                            {g.field === 'topic' ? (
                              <span lang="am">{g.raw}</span>
                            ) : (
                              <input
                                lang="am"
                                value={g.raw}
                                onChange={(e) => editField(g.book, g.day, g.field as EditableField, e.target.value)}
                              />
                            )}
                          </td>
                          <td>
                            {g.problems.map((p, i) => (
                              <div
                                key={i}
                                className="problem"
                                style={{ fontSize: '.78rem', marginBottom: i < g.problems.length - 1 ? 4 : 0 }}
                              >
                                {p.message}
                                {p.suggestion && p.token && g.field !== 'topic' && (
                                  <button
                                    className="small"
                                    type="button"
                                    style={{ marginLeft: 6 }}
                                    onClick={() =>
                                      editField(
                                        g.book, g.day, g.field as EditableField,
                                        // `p.token` is a substring of the *normalised* text, not of
                                        // `g.raw` itself — replace on the same basis.
                                        normalise(g.raw).replace(p.token, p.suggestion!),
                                      )
                                    }
                                  >
                                    Use “{p.suggestion}”
                                  </button>
                                )}
                              </div>
                            ))}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <p className="muted" style={{ margin: 0 }}>
                    Type a correction, or tap a suggestion — the check runs again as you go.
                  </p>
                </div>
              )}

              <div className="card stack" style={{ marginTop: 14 }}>
                <strong>3. Add it</strong>
                <p className="muted" style={{ margin: 0 }}>
                  This creates a new round under “Being prepared”. Members can’t see it until you
                  add it to the schedule.
                </p>
                <div className="row">
                  <button className="primary" onClick={() => void commit()} disabled={committing}>
                    {committing ? 'Importing…' : 'Import this study'}
                  </button>
                </div>
              </div>
            </>
          )}
        </>
      )}
    </>
  )
}
