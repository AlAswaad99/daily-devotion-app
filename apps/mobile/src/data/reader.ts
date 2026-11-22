import { parsePosition, type ReadPosition } from '../lib/read-position'
import { getDatabase, getMeta, setMeta } from '../db/database'
import { enqueue } from '../sync/outbox'
import { flushSoon } from '../sync/sync'
import {
  asHighlightColour, DEFAULT_HIGHLIGHT, type HighlightColour,
} from '../lib/highlight-colours'

/**
 * What the reader remembers.
 *
 * Highlights and bookmarks are stored against the canonical reference, not against a
 * translation, so a member who switches reader language keeps their marks. They are
 * written to the phone first and queued for the account (`sync_reader_data`), so they
 * survive a reinstall and appear on a second phone. A removal is queued too, with its own
 * timestamp: last write wins across phones.
 */

/** The highlighted verses of a chapter, and the colour each is in. */
export async function listHighlights(
  book: number,
  chapter: number,
): Promise<Map<number, HighlightColour>> {
  const db = await getDatabase()
  const rows = await db.getAllAsync<{ verse: number; color: string }>(
    'select verse, color from highlights where book = ? and chapter = ?',
    [book, chapter],
  )
  return new Map(rows.map((r) => [r.verse, asHighlightColour(r.color)]))
}

/** Highlights a verse in a colour (changing it if it already has one), or with `null` removes it. */
export async function setHighlight(
  book: number,
  chapter: number,
  verse: number,
  colour: HighlightColour | null,
): Promise<void> {
  const db = await getDatabase()
  const on = colour !== null
  if (on) {
    await db.runAsync(
      `insert into highlights (book, chapter, verse, color) values (?, ?, ?, ?)
       on conflict(book, chapter, verse) do update set color = excluded.color`,
      [book, chapter, verse, colour],
    )
  } else {
    await db.runAsync('delete from highlights where book = ? and chapter = ? and verse = ?', [
      book,
      chapter,
      verse,
    ])
  }
  await enqueue(
    'highlight',
    { book, chapter, verse, color: colour ?? DEFAULT_HIGHLIGHT, at: new Date().toISOString() },
    on ? 'upsert' : 'delete',
  )
  flushSoon()
}

export async function isBookmarked(book: number, chapter: number): Promise<boolean> {
  const db = await getDatabase()
  const row = await db.getFirstAsync<{ n: number }>(
    'select count(*) as n from bookmarks where book = ? and chapter = ?',
    [book, chapter],
  )
  return (row?.n ?? 0) > 0
}

/** Returns the state it left the chapter in, so the caller does not have to re-read. */
export async function toggleBookmark(book: number, chapter: number): Promise<boolean> {
  const db = await getDatabase()
  const at = new Date().toISOString()
  if (await isBookmarked(book, chapter)) {
    await db.runAsync('delete from bookmarks where book = ? and chapter = ?', [book, chapter])
    await enqueue('bookmark', { book, chapter, at }, 'delete')
    flushSoon()
    return false
  }
  await db.runAsync(
    'insert into bookmarks (book, chapter, created_at) values (?, ?, ?)',
    [book, chapter, at],
  )
  await enqueue('bookmark', { book, chapter, at }, 'upsert')
  flushSoon()
  return true
}

const BACKFILLED = 'reader.queued'

/**
 * Marks made before they synced exist only on this phone. Once, queue them all so the account
 * has them — the first sync after this update is what lifts a phone's existing highlights up.
 */
export async function queueExistingMarks(): Promise<void> {
  if ((await getMeta(BACKFILLED)) === '1') return
  const db = await getDatabase()
  const [highlights, bookmarks] = await Promise.all([
    db.getAllAsync<{ book: number; chapter: number; verse: number; color: string }>(
      'select book, chapter, verse, color from highlights',
    ),
    db.getAllAsync<{ book: number; chapter: number; created_at: string }>('select book, chapter, created_at from bookmarks'),
  ])
  const now = new Date().toISOString()
  for (const h of highlights) await enqueue('highlight', { ...h, color: asHighlightColour(h.color), at: now })
  for (const b of bookmarks) await enqueue('bookmark', { book: b.book, chapter: b.chapter, at: b.created_at || now })
  await setMeta(BACKFILLED, '1')
  if (highlights.length + bookmarks.length > 0) flushSoon()
}

export interface Bookmark {
  book: number
  chapter: number
}

export async function listBookmarks(): Promise<Bookmark[]> {
  const db = await getDatabase()
  return db.getAllAsync<Bookmark>(
    'select book, chapter from bookmarks order by created_at desc',
  )
}

const FONT_KEY = 'reader.fontScale'

export async function readerFontScale(): Promise<number> {
  const stored = await getMeta(FONT_KEY)
  const value = stored === null ? 1 : Number(stored)
  // Clamped on read as well as write: a corrupted value must not make scripture
  // unreadable with no way back, since the control only cycles upward.
  return Number.isFinite(value) ? Math.min(Math.max(value, 0.9), 1.6) : 1
}

export async function setReaderFontScale(scale: number): Promise<void> {
  await setMeta(FONT_KEY, String(Math.min(Math.max(scale, 0.9), 1.6)))
}

/* ------------------------------------------------------------------ where you left off */

const POSITION_KEY = (code: string) => `reader.position.${code}`

/** Each translation remembers its own place: the English Bible and the Amharic one may be elsewhere. */
export async function loadReadPosition(code: string): Promise<ReadPosition | null> {
  return parsePosition(await getMeta(POSITION_KEY(code)))
}

export async function saveReadPosition(code: string, position: ReadPosition): Promise<void> {
  await setMeta(POSITION_KEY(code), JSON.stringify(position))
}
