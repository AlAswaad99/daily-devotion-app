import type { ScriptureRef } from '@abide/domain'
import { supabase } from '../lib/supabase'
import { notesChanged } from '../lib/notes-events'
import {
  cleanFolderName, overlapsPassage, spanOf, type Note, type NoteFolder, type NoteKind, type VerseSpan,
} from '../lib/notes-model'

export type { Note, NoteFolder, NoteKind, VerseSpan } from '../lib/notes-model'

/**
 * The web twin of `notes.ts`.
 *
 * The web build has no local database and no outbox: it reads the account's notes once into
 * memory and writes straight through `sync_notes_data`, the same function the phone's outbox
 * flushes to. A write that fails throws, since there is no local copy behind it. The signatures
 * match `notes.ts` exactly, so no screen needs to know which it is talking to.
 */

interface Pulled {
  folders: Array<NoteFolder & { deleted: boolean }>
  notes: Array<Note & { deleted: boolean }>
}

interface Cache {
  notes: Map<string, Note>
  folders: Map<string, NoteFolder>
}

let cache: Cache | null = null
let loading: Promise<Cache> | null = null

/** Drops what was read, on sign-out. */
export function resetNotes(): void {
  cache = null
  loading = null
}

async function load(): Promise<Cache> {
  if (cache) return cache
  loading ??= (async () => {
    const { data, error } = await supabase.rpc('pull_notes_data', { p_since: null })
    if (error) throw error
    const pulled = data as Pulled
    return {
      notes: new Map(pulled.notes.filter((n) => !n.deleted).map((n) => [n.id, stripped(n)])),
      folders: new Map(pulled.folders.filter((f) => !f.deleted).map((f) => [f.id, stripped(f)])),
    }
  })()
    .then((c) => {
      cache = c
      loading = null
      return c
    })
    .catch((error: unknown) => {
      loading = null
      throw error
    })
  return loading
}

function stripped<T extends { deleted?: boolean }>(row: T): Omit<T, 'deleted'> {
  const { deleted: _deleted, ...rest } = row
  return rest
}

async function send(
  entity: 'note' | 'note_folder',
  payload: Record<string, unknown>,
  op: 'upsert' | 'delete' = 'upsert',
): Promise<void> {
  const clientId = crypto.randomUUID()
  const { data, error } = await supabase.rpc('sync_notes_data', {
    p_items: [{ client_id: clientId, entity, op, payload }],
  })
  if (error) throw error
  const result = data as { rejected?: Array<{ client_id: string; reason: string }> }
  const rejection = result.rejected?.find((r) => r.client_id === clientId)
  if (rejection) throw new Error(`${entity} rejected: ${rejection.reason}`)
}

const now = () => new Date().toISOString()
const after = (previous: string) =>
  new Date(Math.max(Date.now(), Date.parse(previous) + 1)).toISOString()

/* ------------------------------------------------------------------------ reads */

export async function listNotes(): Promise<Note[]> {
  const { notes } = await load()
  return [...notes.values()].sort((a, b) => b.updated_at.localeCompare(a.updated_at))
}

export async function getNote(id: string): Promise<Note | null> {
  return (await load()).notes.get(id) ?? null
}

export async function listFolders(): Promise<NoteFolder[]> {
  const { folders } = await load()
  return [...folders.values()].sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }))
}

export async function listVerseNotes(book: number, chapter: number): Promise<Note[]> {
  return (await listNotes())
    .filter((n) => n.kind === 'verse' && n.book === book && n.chapter === chapter)
    .sort((a, b) => (a.verse_start ?? 0) - (b.verse_start ?? 0))
}

export async function listDevotionNotes(dayId: string): Promise<Note[]> {
  return (await listNotes())
    .filter((n) => n.kind === 'devotion' && n.devotion_day_id === dayId)
    .sort((a, b) => a.created_at.localeCompare(b.created_at))
}

export async function listVerseNotesWithin(passage: ScriptureRef): Promise<Note[]> {
  return (await listNotes()).filter((n) => {
    const span = spanOf(n)
    return span !== null && overlapsPassage(span, passage)
  })
}

/* ----------------------------------------------------------------------- notes */

export interface NoteDraft {
  kind: NoteKind
  body: string
  devotionDayId?: string
  span?: VerseSpan
  folderId?: string | null
}

export async function createNote(draft: NoteDraft): Promise<Note> {
  const at = now()
  const note: Note = {
    id: crypto.randomUUID(),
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
  await send('note', { ...note })
  ;(await load()).notes.set(note.id, note)
  notesChanged()
  return note
}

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
  await send('note', { ...next })
  ;(await load()).notes.set(id, next)
  notesChanged()
  return next
}

export async function moveNotes(ids: readonly string[], folderId: string | null): Promise<void> {
  for (const id of ids) {
    const note = await getNote(id)
    if (note && note.kind !== 'devotion') await updateNote(id, { folderId })
  }
}

export async function deleteNote(id: string): Promise<Note | null> {
  const note = await getNote(id)
  if (!note) return null
  const removedAt = after(note.updated_at)
  await send('note', { id, at: removedAt }, 'delete')
  ;(await load()).notes.delete(id)
  notesChanged()
  // As of the removal, so that putting it back is strictly later than it.
  return { ...note, updated_at: removedAt }
}

export async function restoreNote(note: Note): Promise<void> {
  const back: Note = { ...note, updated_at: after(note.updated_at) }
  await send('note', { ...back })
  ;(await load()).notes.set(back.id, back)
  notesChanged()
}

/* --------------------------------------------------------------------- folders */

export async function createFolder(name: string): Promise<NoteFolder> {
  const at = now()
  const folder: NoteFolder = {
    id: crypto.randomUUID(), name: cleanFolderName(name), created_at: at, updated_at: at,
  }
  await send('note_folder', { ...folder })
  ;(await load()).folders.set(folder.id, folder)
  notesChanged()
  return folder
}

export async function renameFolder(id: string, name: string): Promise<void> {
  const row = (await load()).folders.get(id)
  if (!row) return
  const next: NoteFolder = { ...row, name: cleanFolderName(name), updated_at: after(row.updated_at) }
  await send('note_folder', { ...next })
  ;(await load()).folders.set(id, next)
  notesChanged()
}

export async function deleteFolder(id: string, notes: 'move' | 'delete'): Promise<void> {
  const { notes: all, folders } = await load()
  for (const note of [...all.values()].filter((n) => n.folder_id === id)) {
    if (notes === 'move') await updateNote(note.id, { folderId: null })
    else await deleteNote(note.id)
  }
  await send('note_folder', { id, at: now() }, 'delete')
  folders.delete(id)
  notesChanged()
}
