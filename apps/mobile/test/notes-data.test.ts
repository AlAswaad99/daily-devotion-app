import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SCHEMA } from '../src/db/schema'

/**
 * The notes data layer, run against a plain SQLite with the real schema.
 *
 * `expo-sqlite` needs a device, so `getDatabase` is replaced by an adapter over Node's own SQLite
 * that answers the three calls the layer makes; the outbox is replaced by a list, so what each
 * change *queues for the account* can be read off directly. Everything else — the SQL, the rules
 * about folders, the order things are queued in — is the real code.
 */
const { DatabaseSync } = process.getBuiltinModule('node:sqlite')

let sqlite: InstanceType<typeof DatabaseSync>
const queued: Array<{ entity: string; payload: Record<string, unknown>; op: string }> = []
let nextId = 0

// A bare `?` in SQL takes the arguments in order, either spread or as one array.
const args = (rest: unknown[]) => (rest.length === 1 && Array.isArray(rest[0]) ? rest[0] : rest) as never[]

vi.mock('../src/db/database', () => ({
  getDatabase: async () => ({
    getAllAsync: async (sql: string, ...rest: unknown[]) => sqlite.prepare(sql).all(...args(rest)),
    getFirstAsync: async (sql: string, ...rest: unknown[]) =>
      sqlite.prepare(sql).get(...args(rest)) ?? null,
    runAsync: async (sql: string, ...rest: unknown[]) => {
      sqlite.prepare(sql).run(...args(rest))
    },
  }),
}))
vi.mock('../src/sync/outbox', () => ({
  enqueue: async (entity: string, payload: Record<string, unknown>, op = 'upsert') => {
    queued.push({ entity, payload, op })
    return 'client-id'
  },
  // What has not been sent yet can be taken back: the list is the unsent queue.
  discardQueued: async (entity: string, op: string, id: string) => {
    for (let i = queued.length - 1; i >= 0; i--) {
      const q = queued[i]!
      if (q.entity === entity && q.op === op && q.payload.id === id) queued.splice(i, 1)
    }
  },
}))
vi.mock('../src/sync/sync', () => ({ flushSoon: () => {} }))
vi.mock('expo-crypto', () => ({ randomUUID: () => `id-${++nextId}` }))

const notes = await import('../src/data/notes')

beforeEach(() => {
  sqlite = new DatabaseSync(':memory:')
  sqlite.exec(SCHEMA.replace('pragma journal_mode = WAL;', ''))
  queued.length = 0
  nextId = 0
})

const verse = { book: 19, chapter: 23, verseStart: 1, verseEnd: 3 }

describe('creating notes', () => {
  it('writes a custom note locally and queues it for the account', async () => {
    const made = await notes.createNote({ kind: 'custom', body: '<p>Sunday</p>' })
    expect(await notes.getNote(made.id)).toMatchObject({ kind: 'custom', folder_id: null })
    expect(queued).toHaveLength(1)
    expect(queued[0]).toMatchObject({ entity: 'note', op: 'upsert', payload: { id: made.id, kind: 'custom' } })
  })

  it('keeps a verse note on its verses and a devotion note on its day, and no folder on a devotion note', async () => {
    const v = await notes.createNote({ kind: 'verse', body: 'v', span: verse, folderId: null })
    const d = await notes.createNote({ kind: 'devotion', body: 'd', devotionDayId: 'day-1', folderId: 'f' })
    expect(await notes.getNote(v.id)).toMatchObject({ book: 19, chapter: 23, verse_start: 1, verse_end: 3 })
    expect(await notes.getNote(d.id)).toMatchObject({ devotion_day_id: 'day-1', folder_id: null, book: null })
  })

  it('lists a chapter\'s verse notes and a day\'s devotion notes', async () => {
    await notes.createNote({ kind: 'verse', body: 'a', span: verse })
    await notes.createNote({ kind: 'verse', body: 'b', span: { ...verse, chapter: 24 } })
    await notes.createNote({ kind: 'devotion', body: 'c', devotionDayId: 'day-1' })
    expect((await notes.listVerseNotes(19, 23)).map((n) => n.body)).toEqual(['a'])
    expect((await notes.listDevotionNotes('day-1')).map((n) => n.body)).toEqual(['c'])
  })

  it('finds the verse notes that share a verse with a passage', async () => {
    await notes.createNote({ kind: 'verse', body: 'in', span: { book: 19, chapter: 23, verseStart: 2, verseEnd: 2 } })
    await notes.createNote({ kind: 'verse', body: 'out', span: { book: 19, chapter: 23, verseStart: 9, verseEnd: 9 } })
    const found = await notes.listVerseNotesWithin({
      book: 19, chapter: 23, verseStart: 1, verseEnd: 4, chapterEnd: null, raw: '',
    })
    expect(found.map((n) => n.body)).toEqual(['in'])
  })
})

describe('editing notes', () => {
  it('moves a note to a folder and back to Untitled, each queued as a later edit', async () => {
    const folder = await notes.createFolder('Sermons')
    const made = await notes.createNote({ kind: 'custom', body: 'x' })
    await notes.moveNotes([made.id], folder.id)
    expect((await notes.getNote(made.id))!.folder_id).toBe(folder.id)
    await notes.moveNotes([made.id], null)
    expect((await notes.getNote(made.id))!.folder_id).toBeNull()

    const edits = queued.filter((q) => q.entity === 'note').map((q) => q.payload.updated_at as string)
    expect([...edits].sort()).toEqual(edits)
    expect(new Set(edits).size).toBe(edits.length)
  })

  it('never moves a devotion note into a folder', async () => {
    const folder = await notes.createFolder('Sermons')
    const d = await notes.createNote({ kind: 'devotion', body: 'd', devotionDayId: 'day-1' })
    await notes.moveNotes([d.id], folder.id)
    expect((await notes.getNote(d.id))!.folder_id).toBeNull()
  })

  it('gives every edit a strictly later time, even two in the same millisecond', async () => {
    const made = await notes.createNote({ kind: 'custom', body: 'one' })
    const a = await notes.updateNote(made.id, { body: 'two' })
    const b = await notes.updateNote(made.id, { body: 'three' })
    expect(a!.updated_at > made.updated_at).toBe(true)
    expect(b!.updated_at > a!.updated_at).toBe(true)
  })

  it('answers null for a note that is gone', async () => {
    expect(await notes.updateNote('missing', { body: 'x' })).toBeNull()
  })
})

describe('deleting and restoring', () => {
  it('removes a note, queues a removal later than its last edit, and Undo brings it back', async () => {
    const made = await notes.createNote({ kind: 'custom', body: 'keep me' })
    const gone = await notes.deleteNote(made.id)
    expect(gone!.body).toBe('keep me')
    expect(await notes.getNote(made.id)).toBeNull()

    const removal = queued.at(-1)!
    expect(removal).toMatchObject({ entity: 'note', op: 'delete' })
    expect((removal.payload.at as string) > made.updated_at).toBe(true)
    const removedAt = removal.payload.at as string

    await notes.restoreNote(gone!)
    expect(await notes.getNote(made.id)).toMatchObject({ body: 'keep me' })
    const back = queued.at(-1)!
    expect(back.op).toBe('upsert')
    expect((back.payload.updated_at as string) > removedAt).toBe(true)
  })

  it('cancels a removal that has not been sent, so the two never travel together', async () => {
    // Sent together they would share one server time, and the restore would be refused as no newer.
    const made = await notes.createNote({ kind: 'custom', body: 'keep me' })
    const gone = await notes.deleteNote(made.id)
    await notes.restoreNote(gone!)
    expect(queued.filter((q) => q.op === 'delete')).toEqual([])
    expect(queued.at(-1)).toMatchObject({ op: 'upsert', payload: { id: made.id, body: 'keep me' } })
  })
})

describe('folders', () => {
  it('creates and renames them, trimming the name', async () => {
    const folder = await notes.createFolder('  Sunday   sermons ')
    expect(folder.name).toBe('Sunday sermons')
    await notes.renameFolder(folder.id, 'Sermons')
    expect((await notes.listFolders()).map((f) => f.name)).toEqual(['Sermons'])
  })

  it('lists folders by name regardless of case', async () => {
    await notes.createFolder('beta')
    await notes.createFolder('Alpha')
    expect((await notes.listFolders()).map((f) => f.name)).toEqual(['Alpha', 'beta'])
  })

  it('moves a deleted folder\'s notes to Untitled, queuing them before the folder\'s removal', async () => {
    const folder = await notes.createFolder('Old')
    const made = await notes.createNote({ kind: 'custom', body: 'x', folderId: folder.id })
    queued.length = 0

    await notes.deleteFolder(folder.id, 'move')

    expect((await notes.getNote(made.id))!.folder_id).toBeNull()
    expect(await notes.listFolders()).toEqual([])
    expect(queued.map((q) => `${q.entity}:${q.op}`)).toEqual(['note:upsert', 'note_folder:delete'])
    expect(queued[0]!.payload.folder_id).toBeNull()
  })

  it('deletes the notes with the folder when asked, notes first', async () => {
    const folder = await notes.createFolder('Old')
    await notes.createNote({ kind: 'custom', body: 'a', folderId: folder.id })
    await notes.createNote({ kind: 'custom', body: 'b', folderId: folder.id })
    const outside = await notes.createNote({ kind: 'custom', body: 'c' })
    queued.length = 0

    await notes.deleteFolder(folder.id, 'delete')

    expect((await notes.listNotes()).map((n) => n.id)).toEqual([outside.id])
    expect(queued.map((q) => `${q.entity}:${q.op}`)).toEqual([
      'note:delete', 'note:delete', 'note_folder:delete',
    ])
  })
})
