import * as SQLite from 'expo-sqlite'
import { installDatabase } from './asset-db'
import { log } from './log'

/**
 * The bundled commentary: Matthew Henry's Concise Commentary, in English, public domain
 * (`scripts/build-commentary.py`).
 *
 * Read-only and kept apart from both the app's own database and the Bible's, for the reasons the
 * Bible's is: it never changes, is never synced, and must not be touched by a schema migration. It
 * is copied out of the app bundle the first time it is needed, and the copy is checked by size so
 * an interrupted first run cannot leave an empty file that every later launch trusts.
 */

export interface CommentarySection {
  /** The first verse the section speaks to. */
  verse: number
  /** The printed edition's own heading ("Verses 3-5"), or empty. */
  heading: string
  /** Plain text; paragraphs are separated by a blank line. */
  body: string
}

export interface CommentaryInfo {
  name: string
  language: string
  license: string
  source: string
}

let opening: Promise<SQLite.SQLiteDatabase | null> | null = null

async function open(): Promise<SQLite.SQLiteDatabase | null> {
  try {
    await installDatabase('mhcc.db', require('../../assets/commentary/mhcc.db'))
    return await SQLite.openDatabaseAsync('mhcc.db')
  } catch (error) {
    // No commentary is an ordinary answer, not a crash: the chapter simply has none to show.
    log.info('commentary', 'could not open the commentary', {
      message: error instanceof Error ? error.message : String(error),
    })
    return null
  }
}

const commentaryDb = (): Promise<SQLite.SQLiteDatabase | null> => (opening ??= open())

/** A chapter's sections, in reading order; empty when the commentary has nothing on it. */
export async function commentaryFor(book: number, chapter: number): Promise<CommentarySection[]> {
  const db = await commentaryDb()
  if (!db) return []
  return db.getAllAsync<CommentarySection>(
    'select verse, heading, body from commentary where book = ? and chapter = ? order by ord',
    [book, chapter],
  )
}

/** Which chapters of a book have commentary, for the picker and for hiding the icon where there is none. */
export async function commentaryChapters(book: number): Promise<number[]> {
  const db = await commentaryDb()
  if (!db) return []
  const rows = await db.getAllAsync<{ chapter: number }>(
    'select distinct chapter from commentary where book = ? order by chapter',
    [book],
  )
  return rows.map((r) => r.chapter)
}

export async function commentaryInfo(): Promise<CommentaryInfo | null> {
  const db = await commentaryDb()
  if (!db) return null
  const rows = await db.getAllAsync<{ key: string; value: string }>('select key, value from meta')
  const meta = Object.fromEntries(rows.map((r) => [r.key, r.value]))
  return {
    name: meta.name ?? '',
    language: meta.language ?? 'en',
    license: meta.license ?? '',
    source: meta.source ?? '',
  }
}

/** Every chapter that has commentary, in Bible order: what the picker offers and the arrows step through. */
export async function commentaryIndex(): Promise<Array<{ book: number; chapter: number }>> {
  const db = await commentaryDb()
  if (!db) return []
  return db.getAllAsync<{ book: number; chapter: number }>(
    'select distinct book, chapter from commentary order by book, chapter',
  )
}
