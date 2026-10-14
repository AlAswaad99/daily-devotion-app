import type { ScriptureRef } from '@abide/domain'
import { snippet, toPlain } from './rich-text'

/**
 * What a note is, and the rules about notes that need no database.
 *
 * Three kinds share one shape. A *devotion* note belongs to a devotion day; a *verse* note to a
 * verse or a run of verses in one chapter, by canonical reference rather than by translation; a
 * *custom* note to nothing. Verse and custom notes sit in a folder — one level deep — or in the
 * "Untitled" folder, which is not a row but the place a note is when `folder_id` is `null`, so it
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
  /** `null` is the Untitled folder. Devotion notes have no folder. */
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

/** The Untitled folder's place in a picker: not a row, so it has no id of its own. */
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

/** Notes per folder id, with `null` counting the Untitled folder. Devotion notes are not in any. */
export function folderCounts(notes: readonly Note[]): Map<string | null, number> {
  const counts = new Map<string | null, number>()
  for (const n of notes) {
    if (n.kind === 'devotion') continue
    counts.set(n.folder_id, (counts.get(n.folder_id) ?? 0) + 1)
  }
  return counts
}

/** A note's folder, falling back to Untitled when its folder has since gone. */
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
