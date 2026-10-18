import * as Crypto from 'expo-crypto'
import type { ScriptureRef } from '@abide/domain'
import { getDatabase } from '../db/database'
import { discardQueued, enqueue } from '../sync/outbox'
import { flushSoon } from '../sync/sync'
import { notesChanged } from '../lib/notes-events'
import {
  cleanFolderName, overlapsPassage, spanOf, type Note, type NoteFolder, type NoteKind, type VerseSpan,
} from '../lib/notes-model'

export type { Note, NoteFolder, NoteKind, VerseSpan } from '../lib/notes-model'

/**
 * Notes and folders, on the phone first.
 *
 * Every change is written to the local database and queued for the account (`sync_notes_data`),
 * so a note is kept in airplane mode and arrives on another phone when there is a connection.
 * A removal is a deleted row here and a tombstone on the server, which is how it reaches the
 * member's other phones. Nothing here waits for the network. Last write wins, per note, on the
 * time the change was made.
 *
 * Devotion notes are the ones written *beside* a devotion's prompted reflection; the reflection
 * itself stays in `repository.ts` and is shown with them, but is not a row in this table.
 */

const COLUMNS =
  'id, kind, body, devotion_day_id, book, chapter, verse_start, verse_end, folder_id, created_at, updated_at'

const now = () => new Date().toISOString()

/** A later time than `previous`, even for two edits in the same millisecond: the server only takes a strictly newer one. */
const after = (previous: string) =>
  new Date(Math.max(Date.now(), Date.parse(previous) + 1)).toISOString()

const notePayload = (n: Note): Record<string, unknown> => ({ ...n })

async function queueNote(n: Note): Promise<void> {
  await enqueue('note', notePayload(n))
  flushSoon()
}

/* ------------------------------------------------------------------------ reads */

export async function listNotes(): Promise<Note[]> {
  const db = await getDatabase()
  return db.getAllAsync<Note>(`select ${COLUMNS} from notes order by updated_at desc`)
}

export async function getNote(id: string): Promise<Note | null> {
  const db = await getDatabase()
  return (await db.getFirstAsync<Note>(`select ${COLUMNS} from notes where id = ?`, id)) ?? null
}

export async function listFolders(): Promise<NoteFolder[]> {
  const db = await getDatabase()
  return db.getAllAsync<NoteFolder>(
    'select id, name, created_at, updated_at from note_folders order by name collate nocase',
  )
}

/** The verse notes on one chapter, for the markers in the reader. */
export async function listVerseNotes(book: number, chapter: number): Promise<Note[]> {
  const db = await getDatabase()
  return db.getAllAsync<Note>(
    `select ${COLUMNS} from notes where kind = 'verse' and book = ? and chapter = ?
     order by verse_start, updated_at`,
    book, chapter,
  )
}

/** The notes written beside one devotion, oldest first. */
export async function listDevotionNotes(dayId: string): Promise<Note[]> {
  const db = await getDatabase()
  return db.getAllAsync<Note>(
    `select ${COLUMNS} from notes where kind = 'devotion' and devotion_day_id = ?
     order by created_at`,
    dayId,
  )
}

/** The verse notes that share a verse with a passage: what sits beside a devotion on its page. */
export async function listVerseNotesWithin(passage: ScriptureRef): Promise<Note[]> {
  const db = await getDatabase()
  const rows = await db.getAllAsync<Note>(
    `select ${COLUMNS} from notes where kind = 'verse' and book = ? order by chapter, verse_start`,
    passage.book,
  )
  return rows.filter((n) => {
    const span = spanOf(n)
    return span !== null && overlapsPassage(span, passage)
  })
}

/* ----------------------------------------------------------------------- notes */

export interface NoteDraft {
  kind: NoteKind
  body: string
  /** For a devotion note. */
  devotionDayId?: string
  /** For a verse note. */
  span?: VerseSpan
  /** For a verse or custom note; `null` or absent is Untitled. */
  folderId?: string | null
}

export async function createNote(draft: NoteDraft): Promise<Note> {
  const at = now()
  const note: Note = {
    id: Crypto.randomUUID(),
    kind: draft.kind,
    body: draft.body,
    devotion_day_id: draft.kind === 'devotion' ? (draft.devotionDayId ?? null) : null,
    book: draft.kind === 'verse' ? (draft.span?.book ?? null) : null,
    chapter: draft.kind === 'verse' ? (draft.span?.chapter ?? null) : null,
    verse_start: draft.kind === 'verse' ? (draft.span?.verseStart ?? null) : null,
    verse_end: draft.kind === 'verse' ? (draft.span?.verseEnd ?? null) : null,
    folder_id: draft.kind === 'devotion' ? null : (draft.folderId ?? null),
    created_at: at,
    updated_at: at,
  }
  const db = await getDatabase()
  await db.runAsync(
    `insert into notes (${COLUMNS}) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    note.id, note.kind, note.body, note.devotion_day_id, note.book, note.chapter,
    note.verse_start, note.verse_end, note.folder_id, note.created_at, note.updated_at,
  )
  await queueNote(note)
  notesChanged()
  return note
}

/** Changes a note's words or its folder. Returns the note as saved, or `null` if it is gone. */
export async function updateNote(
  id: string,
  patch: { body?: string; folderId?: string | null },
): Promise<Note | null> {
  const current = await getNote(id)
  if (!current) return null
  const next: Note = {
    ...current,
    body: patch.body ?? current.body,
    folder_id:
      current.kind === 'devotion' ? null : patch.folderId !== undefined ? patch.folderId : current.folder_id,
    updated_at: after(current.updated_at),
  }
  const db = await getDatabase()
  await db.runAsync('update notes set body = ?, folder_id = ?, updated_at = ? where id = ?',
    next.body, next.folder_id, next.updated_at, id)
  await queueNote(next)
  notesChanged()
  return next
}

/** Moves notes to a folder (`null` for Untitled). Devotion notes stay where they are. */
export async function moveNotes(ids: readonly string[], folderId: string | null): Promise<void> {
  for (const id of ids) {
    const note = await getNote(id)
    if (note && note.kind !== 'devotion') await updateNote(id, { folderId })
  }
}

/** Returns the note as it was, so the caller can offer Undo. */
export async function deleteNote(id: string): Promise<Note | null> {
  const note = await getNote(id)
  if (!note) return null
  const removedAt = after(note.updated_at)
  const db = await getDatabase()
  await db.runAsync('delete from notes where id = ?', id)
  await enqueue('note', { id, at: removedAt }, 'delete')
  flushSoon()
  notesChanged()
  // As of the removal, so that putting it back is strictly later than it.
  return { ...note, updated_at: removedAt }
}

/** Puts a deleted note back, as a new edit, so it also comes back on the other phones. */
export async function restoreNote(note: Note): Promise<void> {
  const back: Note = { ...note, updated_at: after(note.updated_at) }
  // A removal still waiting to be sent is simply cancelled; one already sent is outdated by this.
  await discardQueued('note', 'delete', note.id)
  const db = await getDatabase()
  await db.runAsync(
    `insert or replace into notes (${COLUMNS}) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    back.id, back.kind, back.body, back.devotion_day_id, back.book, back.chapter,
    back.verse_start, back.verse_end, back.folder_id, back.created_at, back.updated_at,
  )
  await queueNote(back)
  notesChanged()
}

/* --------------------------------------------------------------------- folders */

export async function createFolder(name: string): Promise<NoteFolder> {
  const at = now()
  const folder: NoteFolder = {
    id: Crypto.randomUUID(), name: cleanFolderName(name), created_at: at, updated_at: at,
  }
  const db = await getDatabase()
  await db.runAsync(
    'insert into note_folders (id, name, created_at, updated_at) values (?, ?, ?, ?)',
    folder.id, folder.name, folder.created_at, folder.updated_at,
  )
  await enqueue('note_folder', { ...folder })
  flushSoon()
  notesChanged()
  return folder
}

export async function renameFolder(id: string, name: string): Promise<void> {
  const db = await getDatabase()
  const row = await db.getFirstAsync<NoteFolder>(
    'select id, name, created_at, updated_at from note_folders where id = ?', id)
  if (!row) return
  const next: NoteFolder = { ...row, name: cleanFolderName(name), updated_at: after(row.updated_at) }
  await db.runAsync('update note_folders set name = ?, updated_at = ? where id = ?', next.name, next.updated_at, id)
  await enqueue('note_folder', { ...next })
  flushSoon()
  notesChanged()
}

/**
 * Removes a folder. Its notes either move to Untitled or go with it; either way they are queued
 * *before* the folder's removal, so the server never sees a note pointing at a folder it has
 * already been told is gone.
 */
export async function deleteFolder(id: string, notes: 'move' | 'delete'): Promise<void> {
  const db = await getDatabase()
  const inside = await db.getAllAsync<{ id: string }>('select id from notes where folder_id = ?', id)
  for (const { id: noteId } of inside) {
    if (notes === 'move') await updateNote(noteId, { folderId: null })
    else await deleteNote(noteId)
  }
  await db.runAsync('delete from note_folders where id = ?', id)
  await enqueue('note_folder', { id, at: now() }, 'delete')
  flushSoon()
  notesChanged()
}
