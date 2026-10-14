import { describe, expect, it } from 'vitest'
import type { ScriptureRef } from '@abide/domain'
import {
  cleanFolderName, coversVerse, effectiveFolder, extendSelection, folderCounts, folderNameProblem,
  groupBySeries, notePreview, overlapsPassage, spanOf, spanRef, summaryBody,
  type DevotionEntry, type Note, type NoteFolder,
} from '../src/lib/notes-model'

const note = (over: Partial<Note>): Note => ({
  id: 'n', kind: 'custom', body: '<p>Body</p>', devotion_day_id: null, book: null, chapter: null,
  verse_start: null, verse_end: null, folder_id: null, created_at: '2026-10-01T00:00:00Z',
  updated_at: '2026-10-01T00:00:00Z', ...over,
})

const folder = (id: string, name: string): NoteFolder => ({
  id, name, created_at: '2026-10-01T00:00:00Z', updated_at: '2026-10-01T00:00:00Z',
})

const passage = (over: Partial<ScriptureRef>): ScriptureRef => ({
  book: 19, chapter: 23, verseStart: null, verseEnd: null, chapterEnd: null, raw: '', ...over,
})

describe('folder names', () => {
  it('are one trimmed line, not too long', () => {
    expect(cleanFolderName('  Sunday   sermons \n')).toBe('Sunday sermons')
    expect(cleanFolderName('x'.repeat(100))).toHaveLength(60)
  })

  it('cannot be empty or repeat another folder, whatever the case', () => {
    const existing = [folder('a', 'Sermons'), folder('b', 'Prayer')]
    expect(folderNameProblem('   ', existing)).toBe('empty')
    expect(folderNameProblem(' sermons ', existing)).toBe('taken')
    expect(folderNameProblem('Study', existing)).toBeNull()
  })

  it('may keep its own name when it is renamed', () => {
    expect(folderNameProblem('Sermons', [folder('a', 'Sermons')], 'a')).toBeNull()
  })
})

describe('notes in folders', () => {
  it('are counted per folder, Untitled as null, devotion notes in none', () => {
    const counts = folderCounts([
      note({ id: '1', folder_id: 'f1' }),
      note({ id: '2', folder_id: 'f1' }),
      note({ id: '3', folder_id: null }),
      note({ id: '4', kind: 'devotion', devotion_day_id: 'd', folder_id: null }),
    ])
    expect(counts.get('f1')).toBe(2)
    expect(counts.get(null)).toBe(1)
  })

  it('fall back to Untitled when their folder has gone', () => {
    const folders = [folder('f1', 'Sermons')]
    expect(effectiveFolder(note({ folder_id: 'f1' }), folders)).toBe('f1')
    expect(effectiveFolder(note({ folder_id: 'gone' }), folders)).toBeNull()
    expect(effectiveFolder(note({ folder_id: null }), folders)).toBeNull()
  })
})

describe('a verse note', () => {
  const verse = note({ kind: 'verse', book: 19, chapter: 23, verse_start: 1, verse_end: 3 })

  it('has a span only when it is a complete verse note', () => {
    expect(spanOf(verse)).toEqual({ book: 19, chapter: 23, verseStart: 1, verseEnd: 3 })
    expect(spanOf(note({ kind: 'custom' }))).toBeNull()
    expect(spanOf(note({ kind: 'verse', book: 19 }))).toBeNull()
  })

  it('prints as a range, or as one verse when it is one', () => {
    expect(spanRef({ book: 19, chapter: 23, verseStart: 1, verseEnd: 3 })).toMatchObject({
      verseStart: 1, verseEnd: 3,
    })
    expect(spanRef({ book: 19, chapter: 23, verseStart: 4, verseEnd: 4 }).verseEnd).toBeNull()
  })

  it('covers the verses of its range and no others', () => {
    expect(coversVerse(verse, 19, 23, 1)).toBe(true)
    expect(coversVerse(verse, 19, 23, 3)).toBe(true)
    expect(coversVerse(verse, 19, 23, 4)).toBe(false)
    expect(coversVerse(verse, 19, 24, 1)).toBe(false)
    expect(coversVerse(verse, 20, 23, 1)).toBe(false)
  })
})

describe('which passages a verse note belongs beside', () => {
  const span = { book: 19, chapter: 23, verseStart: 3, verseEnd: 5 }

  it('matches a whole chapter', () => {
    expect(overlapsPassage(span, passage({}))).toBe(true)
    expect(overlapsPassage(span, passage({ chapter: 24 }))).toBe(false)
  })

  it('matches a verse range by sharing any verse', () => {
    expect(overlapsPassage(span, passage({ verseStart: 1, verseEnd: 3 }))).toBe(true)
    expect(overlapsPassage(span, passage({ verseStart: 5, verseEnd: 9 }))).toBe(true)
    expect(overlapsPassage(span, passage({ verseStart: 6, verseEnd: 9 }))).toBe(false)
    expect(overlapsPassage(span, passage({ verseStart: 1, verseEnd: 2 }))).toBe(false)
  })

  it('treats a start with no end as that one verse', () => {
    expect(overlapsPassage(span, passage({ verseStart: 4 }))).toBe(true)
    expect(overlapsPassage(span, passage({ verseStart: 6 }))).toBe(false)
  })

  it('follows a run across chapters', () => {
    const across = passage({ chapter: 22, verseStart: 30, chapterEnd: 23, verseEnd: 3 })
    expect(overlapsPassage({ book: 19, chapter: 22, verseStart: 31, verseEnd: 31 }, across)).toBe(true)
    expect(overlapsPassage({ book: 19, chapter: 22, verseStart: 1, verseEnd: 29 }, across)).toBe(false)
    expect(overlapsPassage({ book: 19, chapter: 23, verseStart: 3, verseEnd: 3 }, across)).toBe(true)
    expect(overlapsPassage({ book: 19, chapter: 23, verseStart: 4, verseEnd: 4 }, across)).toBe(false)
  })

  it('is never a match in another book', () => {
    expect(overlapsPassage(span, passage({ book: 20 }))).toBe(false)
  })
})

describe('selecting verses in the reader', () => {
  it('starts on the first tap', () => {
    expect(extendSelection(null, null, 4)).toEqual({ anchor: 4, range: [4, 4] })
  })

  it('extends from the anchor to the tapped verse, on either side', () => {
    expect(extendSelection(4, [4, 4], 7)).toEqual({ anchor: 4, range: [4, 7] })
    expect(extendSelection(4, [4, 7], 2)).toEqual({ anchor: 4, range: [2, 4] })
  })

  it('lets go when the only selected verse is tapped again', () => {
    expect(extendSelection(4, [4, 4], 4)).toEqual({ anchor: null, range: null })
  })

  it('keeps a range when its anchor is tapped', () => {
    expect(extendSelection(4, [4, 7], 4)).toEqual({ anchor: 4, range: [4, 4] })
  })
})

describe('a note in a list', () => {
  it('shows its first lines, formatting aside', () => {
    expect(notePreview({ body: '<p>Be <b>still</b></p><p>and know</p>' })).toBe('Be still · and know')
  })
})

const entry = (over: Partial<DevotionEntry>): DevotionEntry => ({
  key: 'k', dayId: 'd1', bookId: 'b1', bookTitleEn: 'Ruth', bookTitleAm: 'ሩት', topicEn: 'T',
  topicAm: 'T', scheduledDate: '2026-10-01', updatedAt: '2026-10-01T10:00:00Z', body: 'x', noteId: null,
  ...over,
})

describe('reflections grouped by series', () => {
  it('puts the series written in most recently first', () => {
    const groups = groupBySeries([
      entry({ key: '1', bookId: 'ruth', updatedAt: '2026-10-01T10:00:00Z' }),
      entry({ key: '2', bookId: 'tim', bookTitleEn: '1 Timothy', updatedAt: '2026-10-05T10:00:00Z' }),
      entry({ key: '3', bookId: 'ruth', updatedAt: '2026-10-02T10:00:00Z' }),
    ])
    expect(groups.map((g) => g.bookId)).toEqual(['tim', 'ruth'])
  })

  it('lists a series in the order its devotions were issued, a devotion\'s notes oldest first', () => {
    const [group] = groupBySeries([
      entry({ key: 'c', dayId: 'd2', scheduledDate: '2026-10-02' }),
      entry({ key: 'note-late', dayId: 'd1', scheduledDate: '2026-10-01', noteId: 'n2', updatedAt: '2026-10-04T00:00:00Z' }),
      entry({ key: 'reflection', dayId: 'd1', scheduledDate: '2026-10-01', updatedAt: '2026-10-09T00:00:00Z' }),
      entry({ key: 'note-early', dayId: 'd1', scheduledDate: '2026-10-01', noteId: 'n1', updatedAt: '2026-10-02T00:00:00Z' }),
    ])
    expect(group!.entries.map((e) => e.key)).toEqual(['reflection', 'note-early', 'note-late', 'c'])
  })
})

describe('a summary day as one note', () => {
  it('sets each answer under its question and leaves out the unanswered', () => {
    const html = summaryBody(
      [
        { ordinal: 2, body: 'Second <answer>' },
        { ordinal: 1, body: '<p>First</p>' },
        { ordinal: 3, body: '' },
      ],
      [
        { ordinal: 1, text: 'What stood out?' },
        { ordinal: 2, text: 'What will you do?' },
        { ordinal: 3, text: 'Anything else?' },
      ],
    )
    expect(html).toBe(
      '<h2>What stood out?</h2><p>First</p><h2>What will you do?</h2><p>Second &lt;answer&gt;</p>',
    )
  })

  it('still shows an answer whose question is unknown', () => {
    expect(summaryBody([{ ordinal: 1, body: 'Kept' }], [])).toBe('<p>Kept</p>')
  })
})
