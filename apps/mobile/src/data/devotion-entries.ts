import type { Language } from '@abide/domain'
import { getBooks, getLibraryDays, getRounds, getSummaryQuestions, listReflections } from './repository'
import type { RoundInfo } from '../lib/notes-model'
import { listNotes } from './notes'
import { isBlank } from '../lib/rich-text'
import { summaryBody, type DevotionEntry } from '../lib/notes-model'

/**
 * Everything the member has written about a devotion, as one list for the Reflections tab.
 *
 * Three things go into it. The prompted reflection on a devotion day (ordinal 0) is the first
 * thing written about that day. The notes added beside it on the devotion page come next. A
 * summary day keeps one answer per question; those read as a single entry, the questions as
 * headings, as a note would.
 *
 * The prompted reflection and the answers live in `reflections` and the added notes in `notes`;
 * the member sees one kind of thing, which is why they are joined here rather than on a screen.
 */
export async function listDevotionEntries(language: Language): Promise<DevotionEntry[]> {
  const [reflections, notes, days, books] = await Promise.all([
    listReflections(),
    // Added notes are extra: if they cannot be read, the reflections still show.
    listNotes().catch(() => []),
    getLibraryDays(),
    getBooks(),
  ])

  const bookTitles = new Map(books.map((b) => [b.id, b]))
  const roundOf = (bookId: string): string | null => bookTitles.get(bookId)?.round_id ?? null
  const entries: DevotionEntry[] = []

  const answersByDay = new Map<string, typeof reflections>()
  for (const r of reflections) {
    if (r.question_ordinal === 0) {
      entries.push({
        key: `r:${r.devotion_day_id}`,
        dayId: r.devotion_day_id,
        bookId: r.book_id,
        bookTitleEn: r.book_title_en,
        bookTitleAm: r.book_title_am,
        topicEn: r.topic_en,
        topicAm: r.topic_am,
        scheduledDate: r.scheduled_date,
        updatedAt: r.updated_at,
        body: r.body,
        noteId: null,
        roundId: roundOf(r.book_id),
      })
    } else {
      const list = answersByDay.get(r.devotion_day_id) ?? []
      list.push(r)
      answersByDay.set(r.devotion_day_id, list)
    }
  }

  for (const [dayId, answers] of answersByDay) {
    const first = answers[0]!
    const questions = (await getSummaryQuestions(first.book_id)).map((q) => ({
      ordinal: q.ordinal,
      text: language === 'am' ? q.question_am : q.question_en,
    }))
    const body = summaryBody(
      answers.map((a) => ({ ordinal: a.question_ordinal, body: a.body })),
      questions,
    )
    if (isBlank(body)) continue
    entries.push({
      key: `s:${dayId}`,
      dayId,
      bookId: first.book_id,
      bookTitleEn: first.book_title_en,
      bookTitleAm: first.book_title_am,
      topicEn: first.topic_en,
      topicAm: first.topic_am,
      scheduledDate: first.scheduled_date,
      updatedAt: answers.reduce((m, a) => (a.updated_at > m ? a.updated_at : m), ''),
      body,
      noteId: null,
      roundId: roundOf(first.book_id),
    })
  }

  const dayById = new Map(days.map((d) => [d.id, d]))
  for (const n of notes) {
    if (n.kind !== 'devotion' || n.devotion_day_id === null || isBlank(n.body)) continue
    const day = dayById.get(n.devotion_day_id)
    const book = day ? bookTitles.get(day.bookId) : undefined
    if (!day || !book) continue
    entries.push({
      key: `n:${n.id}`,
      dayId: day.id,
      bookId: day.bookId,
      bookTitleEn: book.title_en,
      bookTitleAm: book.title_am,
      topicEn: day.topicEn,
      topicAm: day.topicAm,
      scheduledDate: day.scheduledDate,
      updatedAt: n.updated_at,
      body: n.body,
      noteId: n.id,
      roundId: book.round_id ?? null,
    })
  }

  return entries
}

/** The rounds, oldest first, as the Reflections tab's folders know them. */
export async function listRounds(): Promise<RoundInfo[]> {
  return (await getRounds()).map((r) => ({
    id: r.id,
    phaseCode: r.phase_code,
    roundCode: r.round_code,
    mainVerseEn: r.main_verse_en,
    mainVerseAm: r.main_verse_am,
    startsOn: r.starts_on,
  }))
}
