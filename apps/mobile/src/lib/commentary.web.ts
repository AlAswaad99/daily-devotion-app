import initSqlJs, { type Database } from 'sql.js'
import { Asset } from 'expo-asset'
import { log } from './log'
import type { CommentaryInfo, CommentarySection } from './commentary'

export type { CommentaryInfo, CommentarySection } from './commentary'

/** The web twin of `commentary.ts`: the same bundled file, opened with sql.js. */

let opening: Promise<Database | null> | null = null

async function open(): Promise<Database | null> {
  try {
    const asset = Asset.fromModule(require('../../assets/commentary/mhcc.db'))
    await asset.downloadAsync()
    const uri = asset.localUri ?? asset.uri
    if (!uri) return null
    const [SQL, response] = await Promise.all([
      initSqlJs({ locateFile: (file: string) => `/${file}` }),
      fetch(uri),
    ])
    return new SQL.Database(new Uint8Array(await response.arrayBuffer()))
  } catch (error) {
    log.info('commentary', 'could not open the commentary', {
      message: error instanceof Error ? error.message : String(error),
    })
    return null
  }
}

const commentaryDb = (): Promise<Database | null> => (opening ??= open())

function all<T>(db: Database, sql: string, params: Array<string | number> = []): T[] {
  const stmt = db.prepare(sql)
  try {
    stmt.bind(params)
    const rows: T[] = []
    while (stmt.step()) rows.push(stmt.getAsObject() as T)
    return rows
  } finally {
    stmt.free()
  }
}

export async function commentaryFor(book: number, chapter: number): Promise<CommentarySection[]> {
  const db = await commentaryDb()
  if (!db) return []
  return all<CommentarySection>(
    db,
    'select verse, heading, body from commentary where book = ? and chapter = ? order by ord',
    [book, chapter],
  )
}

export async function commentaryChapters(book: number): Promise<number[]> {
  const db = await commentaryDb()
  if (!db) return []
  return all<{ chapter: number }>(
    db,
    'select distinct chapter from commentary where book = ? order by chapter',
    [book],
  ).map((r) => r.chapter)
}

export async function commentaryInfo(): Promise<CommentaryInfo | null> {
  const db = await commentaryDb()
  if (!db) return null
  const meta = Object.fromEntries(all<{ key: string; value: string }>(db, 'select key, value from meta').map((r) => [r.key, r.value]))
  return { name: meta.name ?? '', language: meta.language ?? 'en', license: meta.license ?? '', source: meta.source ?? '' }
}

export async function commentaryIndex(): Promise<Array<{ book: number; chapter: number }>> {
  const db = await commentaryDb()
  if (!db) return []
  return all<{ book: number; chapter: number }>(db, 'select distinct book, chapter from commentary order by book, chapter')
}
