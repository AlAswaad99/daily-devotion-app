import type { ScriptureRef } from '@abide/domain'
import { snippet, toPlain } from './rich-text'

/**
 * What a note is, and the rules about notes that need no database.
 *
 * Three kinds share one shape. A *devotion* note belongs to a devotion day; a *verse* note to a
 * verse or a run of verses in one chapter, by canonical reference rather than by translation; a
 * *custom* note to nothing. Verse and custom notes sit in a folder — one level deep — or in the
 * "Others" folder, which is not a row but the place a note is when `folder_id` is `null`, so it
 * can be neither renamed nor deleted.
 */

export type NoteKind = 'devotion' | 'verse' | 'custom'

export interface Note {
  id: string
  kind: NoteKind
  /** The editor's HTML, or plain text from before the editor. */
  body: string
  devotion_day_id: string | null
  book: number | null
  chapter: number | null
  verse_start: number | null
  verse_end: number | null
  /** `null` is the Others folder. Devotion notes have no folder. */
  folder_id: string | null
  created_at: string
  updated_at: string
}

export interface NoteFolder {
  id: string
  name: string
  created_at: string
  updated_at: string
}

/** The Others folder's place in a picker: not a row, so it has no id of its own. */
export const UNTITLED_FOLDER: string | null = null

export const MAX_FOLDER_NAME = 60

/** A name a person typed, as one that can be stored: trimmed, in one line, not too long. */
export function cleanFolderName(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim().slice(0, MAX_FOLDER_NAME)
}

/** Whether a folder name is usable, and not taken by another folder (case and spacing aside). */
export function folderNameProblem(
  raw: string,
  existing: readonly NoteFolder[],
  ignoreId?: string,
): 'empty' | 'taken' | null {
  const name = cleanFolderName(raw)
  if (name === '') return 'empty'
  const key = name.toLocaleLowerCase()
  const clash = existing.some((f) => f.id !== ignoreId && f.name.toLocaleLowerCase() === key)
  return clash ? 'taken' : null
}

export const byName = (a: NoteFolder, b: NoteFolder): number =>
  a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })

/** Notes per folder id, with `null` counting the Others folder. Devotion notes are not in any. */
export function folderCounts(notes: readonly Note[]): Map<string | null, number> {
  const counts = new Map<string | null, number>()
  for (const n of notes) {
    if (n.kind === 'devotion') continue
    counts.set(n.folder_id, (counts.get(n.folder_id) ?? 0) + 1)
  }
  return counts
}

/** A note's folder, falling back to Others when its folder has since gone. */
export function effectiveFolder(note: Note, folders: readonly NoteFolder[]): string | null {
  if (note.folder_id === null) return null
  return folders.some((f) => f.id === note.folder_id) ? note.folder_id : null
}

/* ------------------------------------------------------------------ verse references */

export interface VerseSpan {
  book: number
  chapter: number
  verseStart: number
  verseEnd: number
}

export function spanOf(note: Note): VerseSpan | null {
  if (note.kind !== 'verse' || note.book === null || note.chapter === null) return null
  if (note.verse_start === null || note.verse_end === null) return null
  return {
    book: note.book,
    chapter: note.chapter,
    verseStart: note.verse_start,
    verseEnd: note.verse_end,
  }
}

/** The span as a reference the rest of the app already knows how to print. */
export function spanRef(span: VerseSpan): ScriptureRef {
  return {
    book: span.book,
    chapter: span.chapter,
    verseStart: span.verseStart,
    verseEnd: span.verseEnd === span.verseStart ? null : span.verseEnd,
    chapterEnd: null,
    raw: '',
  }
}

/**
 * Whether a span of verses falls inside a passage (a devotion's passage: a whole chapter, a
 * verse range, or a run across chapters). Sharing even one verse counts.
 */
export function overlapsPassage(span: VerseSpan, passage: ScriptureRef): boolean {
  if (span.book !== passage.book) return false
  const first = passage.chapter
  const last = passage.chapterEnd ?? passage.chapter
  if (span.chapter < first || span.chapter > last) return false

  const from = span.chapter === first ? (passage.verseStart ?? 1) : 1
  let to = Number.POSITIVE_INFINITY
  if (span.chapter === last) {
    // A run across chapters ends at `verseEnd` of the last; within one chapter, a start with no
    // end is that one verse, and neither is the whole chapter.
    if (passage.chapterEnd !== null) to = passage.verseEnd ?? to
    else if (passage.verseStart !== null) to = passage.verseEnd ?? passage.verseStart
  }
  return span.verseStart <= to && span.verseEnd >= from
}

/** Whether a note covers a given verse of a chapter. */
export function coversVerse(note: Note, book: number, chapter: number, verse: number): boolean {
  const span = spanOf(note)
  return (
    span !== null && span.book === book && span.chapter === chapter &&
    verse >= span.verseStart && verse <= span.verseEnd
  )
}

/**
 * The verses a run of taps selects. The first tap anchors; a later tap extends from the anchor to
 * it, whichever side it is on; tapping the anchor again, with nothing else selected, lets go.
 */
export function extendSelection(
  anchor: number | null,
  current: readonly [number, number] | null,
  tapped: number,
): { anchor: number | null; range: [number, number] | null } {
  if (anchor === null || current === null) return { anchor: tapped, range: [tapped, tapped] }
  if (tapped === anchor && current[0] === current[1]) return { anchor: null, range: null }
  return { anchor, range: [Math.min(anchor, tapped), Math.max(anchor, tapped)] }
}

/* ----------------------------------------------------------------- list text */

/** What a list shows for a note, there being no titles: its first lines. */
export const notePreview = (note: Pick<Note, 'body'>, max = 160): string => snippet(note.body, max)

export const noteIsBlank = (body: string): boolean => toPlain(body).trim() === ''

/* ------------------------------------------------------- the Reflections tab */

/** One thing written about a devotion, from either the prompted reflection or an added note. */
export interface DevotionEntry {
  /** Stable across both sources. */
  key: string
  dayId: string
  bookId: string
  bookTitleEn: string
  bookTitleAm: string
  topicEn: string
  topicAm: string
  scheduledDate: string
  updatedAt: string
  body: string
  /** The id of the added note, when this is one; the prompted reflection has none. */
  noteId: string | null
  /** The round the devotion's series belongs to; null when the phone does not know. */
  roundId: string | null
}

export interface SeriesGroup {
  bookId: string
  titleEn: string
  titleAm: string
  entries: DevotionEntry[]
}

/**
 * Entries grouped by series. A series is placed by its most recent writing, so the one being
 * worked in sits at the top; within a series the devotions run in the order they were issued,
 * which is how a series is read, and a devotion's own notes run oldest first.
 */
export function groupBySeries(entries: readonly DevotionEntry[]): SeriesGroup[] {
  const groups = new Map<string, SeriesGroup>()
  for (const e of entries) {
    let group = groups.get(e.bookId)
    if (!group) {
      group = { bookId: e.bookId, titleEn: e.bookTitleEn, titleAm: e.bookTitleAm, entries: [] }
      groups.set(e.bookId, group)
    }
    group.entries.push(e)
  }
  const latest = (g: SeriesGroup) => g.entries.reduce((m, e) => (e.updatedAt > m ? e.updatedAt : m), '')
  for (const g of groups.values()) {
    g.entries.sort(
      (a, b) =>
        a.scheduledDate.localeCompare(b.scheduledDate) ||
        a.dayId.localeCompare(b.dayId) ||
        // The reflection is the first thing written about a day; added notes follow it.
        Number(a.noteId !== null) - Number(b.noteId !== null) ||
        a.updatedAt.localeCompare(b.updatedAt),
    )
  }
  return [...groups.values()].sort((a, b) => latest(b).localeCompare(latest(a)))
}

/* ------------------------------------------------------- the round folders */

/** What the phone knows of a round: the ministry's own codes, its main verse and when it began. */
export interface RoundInfo {
  id: string
  phaseCode: string
  roundCode: string
  mainVerseEn: string
  mainVerseAm: string
  startsOn: string | null
}

/** A round's folder on the Reflections tab: everything written in it, by series. */
export interface RoundGroup {
  /** The folder's key: the round's id, or {@link NO_ROUND} for writing whose round is not known. */
  key: string
  round: RoundInfo | null
  /** How many things were written in it. */
  count: number
  series: SeriesGroup[]
}

/** The folder for writing whose round the phone cannot place. It sorts last. */
export const NO_ROUND = '__no_round'

/** "01" is round 1: the ministry numbers rounds with a leading zero, and a member counts without one. */
const plainCode = (code: string): string => (/^\d+$/.test(code) ? String(parseInt(code, 10)) : code)

/**
 * The words a round's folder is named with. The round's own number always; the phase's as well only
 * when the phone holds more than one phase, since "Round 1" alone would then name two folders.
 */
export function roundName(round: RoundInfo, all: readonly RoundInfo[]): { phase: string | null; round: string } {
  const phases = new Set(all.map((r) => r.phaseCode))
  return { phase: phases.size > 1 ? plainCode(round.phaseCode) : null, round: plainCode(round.roundCode) }
}

/**
 * Entries kept in folders, one per round, newest round first. A round with nothing written in it
 * has no folder. Inside a folder the writing is grouped by series as it is everywhere else.
 */
export function groupByRound(entries: readonly DevotionEntry[], rounds: readonly RoundInfo[]): RoundGroup[] {
  const known = new Map(rounds.map((r) => [r.id, r]))
  const byRound = new Map<string, DevotionEntry[]>()
  for (const e of entries) {
    const key = e.roundId !== null && known.has(e.roundId) ? e.roundId : NO_ROUND
    const list = byRound.get(key)
    if (list) list.push(e)
    else byRound.set(key, [e])
  }
  const order = (key: string): number => (key === NO_ROUND ? -1 : rounds.findIndex((r) => r.id === key))
  return [...byRound.entries()]
    .sort(([a], [b]) => {
      // Newest round first, which is the end of the oldest-first list; the unplaced folder last.
      if (a === NO_ROUND || b === NO_ROUND) return Number(a === NO_ROUND) - Number(b === NO_ROUND)
      return order(b) - order(a)
    })
    .map(([key, list]) => ({
      key,
      round: known.get(key) ?? null,
      count: list.length,
      series: groupBySeries(list),
    }))
}

export interface SummaryAnswer {
  ordinal: number
  body: string
}

/**
 * A summary day asks three or four questions and keeps an answer to each; it reads as one note,
 * with the questions as headings. Unanswered questions are left out.
 */
export function summaryBody(
  answers: readonly SummaryAnswer[],
  questions: ReadonlyArray<{ ordinal: number; text: string }>,
): string {
  const text = new Map(questions.map((q) => [q.ordinal, q.text]))
  const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  return [...answers]
    .filter((a) => !noteIsBlank(a.body))
    .sort((a, b) => a.ordinal - b.ordinal)
    .map((a) => {
      const question = text.get(a.ordinal)
      return `${question ? `<h2>${escape(question)}</h2>` : ''}<p>${escape(toPlain(a.body))}</p>`
    })
    .join('')
}
