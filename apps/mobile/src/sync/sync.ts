import * as Network from 'expo-network'
import { supabase } from '../lib/supabase'
import { log } from '../lib/log'
import { asHighlightColour } from '../lib/highlight-colours'
import { markSynced, storePulled, type PrayerSession as PrayerSessionRow } from '../data/prayer'
import {
  getDatabase, getMeta, setMeta, META_LAST_PULL, META_SERVER_TIME, META_STREAK, META_TODAY,
} from '../db/database'
import { countsAgainstItem, type ClientError } from '../lib/offline'
import { pending, recordFailure, reject, remove } from './outbox'
import { sendingBlocked } from './send-gate'
import { simulatedOffline } from '../lib/simulated'

/**
 * One sync: flush what we owe the server, then pull what changed.
 *
 * Flush first. If a completion is sitting in the outbox and we pulled first, the
 * pull would return content that does not know about it and the UI would flicker
 * backwards before flickering forwards again.
 */

export interface SyncResult {
  ok: boolean
  flushed: number
  pulled: number
  today: string | null
  reason?: string
}

let inFlight: Promise<SyncResult> | null = null
let lastCompleted = 0

/**
 * Automatic syncs are debounced. Foreground events and screen focus can fire in
 * quick succession, and these users are on metered mobile data — repeating a pull
 * seven times in ten seconds costs them money for nothing. An explicit
 * pull-to-refresh passes `force`.
 */
export const MIN_AUTO_SYNC_MS = 30_000

export async function isOnline(): Promise<boolean> {
  if (simulatedOffline()) return false
  try {
    const state = await Network.getNetworkStateAsync()
    return Boolean(state.isConnected && state.isInternetReachable !== false)
  } catch {
    // If we cannot tell, assume we are online and let the request fail honestly.
    return true
  }
}

/** Concurrent callers share one run rather than racing each other's writes. */
export function syncNow(options: { force?: boolean; full?: boolean } = {}): Promise<SyncResult> {
  if (inFlight) return inFlight

  const since = Date.now() - lastCompleted
  if (!options.force && since < MIN_AUTO_SYNC_MS) {
    return Promise.resolve({
      ok: true, flushed: 0, pulled: 0, today: null, reason: 'debounced',
    })
  }

  const started = Date.now()
  log.info('sync', 'sync started', { force: options.force ?? false, full: options.full ?? false })
  inFlight = run(options.full ?? false)
    .then((result) => {
      log.info('sync', result.ok ? 'sync finished' : 'sync did not finish', {
        ms: Date.now() - started,
        flushed: result.flushed,
        pulled: result.pulled,
        reason: result.reason ?? null,
        today: result.today,
      })
      return result
    })
    .finally(() => {
      inFlight = null
      lastCompleted = Date.now()
    })
  return inFlight
}

async function run(full: boolean): Promise<SyncResult> {
  if (sendingBlocked()) {
    log.info('sync', 'sign-in has ended; keeping everything on the phone until it is renewed')
    return {
      ok: false, flushed: 0, pulled: 0, today: await getMeta(META_TODAY), reason: 'signed-out',
    }
  }
  if (!(await isOnline())) {
    log.info('sync', 'offline; staying with local data')
    return {
      ok: false, flushed: 0, pulled: 0, today: await getMeta(META_TODAY), reason: 'offline',
    }
  }

  let flushed = 0
  try {
    flushed = await flush()
  } catch (error) {
    log.error('sync', 'flush failed', error)
    return { ok: false, flushed: 0, pulled: 0, today: await getMeta(META_TODAY), reason: 'flush' }
  }

  try {
    const pulled = await pull(full)
    return { ok: true, flushed, pulled, today: await getMeta(META_TODAY) }
  } catch (error) {
    log.error('sync', 'pull failed', error)
    return { ok: false, flushed, pulled: 0, today: await getMeta(META_TODAY), reason: 'pull' }
  }
}

/** Entities with their own server functions, so `sync_outbox` never has to know about them. */
const READER_ENTITIES = new Set<string>(['highlight', 'bookmark'])
const NOTES_ENTITIES = new Set<string>(['note', 'note_folder'])

/** One flush at a time: a debounced `flushSoon` and a full sync must not send the same rows twice. */
let flushRun: Promise<number> | null = null
function flush(): Promise<number> {
  if (flushRun) return flushRun
  flushRun = doFlush().finally(() => {
    flushRun = null
  })
  return flushRun
}

let flushTimer: ReturnType<typeof setTimeout> | null = null

/**
 * Sends what is queued shortly from now, without a pull — for a change that has just been made
 * on the phone (a highlight, a bookmark) or a connection that has just come back. Debounced, so
 * ten highlights in a row are one request, and quiet when there is no network.
 */
export function flushSoon(delayMs = 3000): void {
  if (flushTimer) clearTimeout(flushTimer)
  flushTimer = setTimeout(() => {
    flushTimer = null
    void (async () => {
      if (sendingBlocked() || !(await isOnline())) return
      try {
        await flush()
      } catch (error) {
        log.info('sync', 'quick flush did not go through', {
          message: error instanceof Error ? error.message : String(error),
        })
      }
    })()
  }, delayMs)
}

type QueuedItems = Awaited<ReturnType<typeof pending>>

/**
 * Sends `items` with `send`, which throws on failure, and keeps one bad row from holding the rest
 * hostage.
 *
 * A request that never arrived (no signal, a timeout) is rethrown untouched: it says nothing
 * about the rows, so it is not counted against them and they go again at the next sync. When the
 * server answers with an error and the batch had more than one item, the items are sent one at a
 * time, in order, so the row at fault is the only one charged an attempt and everything else
 * lands. The count of items the server took is returned.
 */
async function sendIsolating(items: QueuedItems, send: (batch: QueuedItems) => Promise<number>): Promise<number> {
  try {
    return await send(items)
  } catch (error) {
    if (!countsAgainstItem(error as ClientError)) throw error
    const message = error instanceof Error ? error.message : String((error as ClientError).message ?? error)
    if (items.length === 1) {
      await recordFailure([items[0]!.client_id], message)
      throw error
    }

    log.info('sync', 'a batch was refused; sending its items one at a time', { items: items.length })
    let taken = 0
    for (const item of items) {
      try {
        taken += await send([item])
      } catch (single) {
        if (!countsAgainstItem(single as ClientError)) throw single
        await recordFailure([item.client_id], single instanceof Error ? single.message : String((single as ClientError).message ?? single))
      }
    }
    return taken
  }
}

/**
 * Entities that go to a function of their own (reader marks, notes). A server that has not had
 * the migration yet answers "no such function"; that is not the rows' fault, so it does not count
 * against them — they wait.
 */
async function flushTo(rpc: 'sync_reader_data' | 'sync_notes_data', items: QueuedItems): Promise<number> {
  if (items.length === 0) return 0

  const send = async (batch: QueuedItems): Promise<number> => {
    const { data, error } = await supabase.rpc(rpc, {
      p_items: batch.map((i) => ({
        client_id: i.client_id,
        entity: i.entity,
        op: i.op,
        payload: i.payload,
      })),
    })
    if (error) throw error

    const result = data as { rejected?: Array<{ client_id: string }> }
    const rejectedIds = (result.rejected ?? []).map((r) => r.client_id).filter(Boolean)
    await reject(rejectedIds, `server rejected ${rpc} item`)
    const accepted = batch.map((i) => i.client_id).filter((id) => !rejectedIds.includes(id))
    await remove(accepted)
    return accepted.length
  }

  try {
    return await sendIsolating(items, send)
  } catch (error) {
    const e = error as ClientError
    const missing = e.code === 'PGRST202' || /could not find the function/i.test(e.message ?? '')
    if (missing) log.info('sync', `${rpc} is not on the server yet; keeping the items queued`)
    return 0
  }
}

/** One call to `sync_outbox`; throws the server's error, and returns how many items it took. */
async function sendOutbox(items: QueuedItems): Promise<number> {
  const { data, error } = await supabase.rpc('sync_outbox', {
    p_items: items.map((i) => ({
      client_id: i.client_id,
      entity: i.entity,
      op: i.op,
      payload: i.payload,
    })),
  })
  if (error) throw error

  const result = data as {
    applied: number
    skipped: number
    rejected: Array<{ client_id: string; reason: string }>
    today: string
    server_time: string
    streak: unknown
  }
  log.result('sync', 'sync_outbox', { data: result })

  // Anything the server refused on its own terms will never succeed; drop it
  // rather than retrying until the end of time.
  const rejectedIds = (result.rejected ?? []).map((r) => r.client_id).filter(Boolean)
  await reject(rejectedIds, 'server rejected')

  const acceptedIds = items
    .map((i) => i.client_id)
    .filter((id) => !rejectedIds.includes(id))
  await remove(acceptedIds)

  /*
   * Clear `pending` on the prayer sessions that just landed. The outbox row is gone
   * either way, but the local session keeps the flag so the app can tell what the
   * server has actually seen — otherwise a reinstall's pull would be blocked from
   * correcting rows that were never really sent.
   */
  const prayed = items
    .filter((i) => i.entity === 'prayer_session' && !rejectedIds.includes(i.client_id))
    .map((i) => String((i.payload as { id?: string }).id ?? ''))
    .filter(Boolean)
  await markSynced(prayed)

  return acceptedIds.length
}

async function doFlush(): Promise<number> {
  const all = await pending()
  if (all.length === 0) return 0

  const readerItems = all.filter((i) => READER_ENTITIES.has(i.entity))
  const notesItems = all.filter((i) => NOTES_ENTITIES.has(i.entity))
  const items = all.filter((i) => !READER_ENTITIES.has(i.entity) && !NOTES_ENTITIES.has(i.entity))

  let sentReader = 0
  try {
    sentReader = await flushTo('sync_reader_data', readerItems)
    sentReader += await flushTo('sync_notes_data', notesItems)
  } catch (error) {
    log.info('sync', 'reader marks and notes did not send', {
      message: error instanceof Error ? error.message : String(error),
    })
  }
  if (items.length === 0) return sentReader

  log.info('sync', `flushing ${items.length} queued item(s)`)
  return sentReader + (await sendIsolating(items, sendOutbox))
}

async function pull(full: boolean): Promise<number> {
  const db = await getDatabase()

  // The cursor is a claim that everything up to that point is already stored. If
  // the content tables are empty it was not, so ignore it and pull everything —
  // otherwise a single lost write leaves the app permanently empty, with the
  // server correctly reporting that nothing has changed since.
  //
  // `full` is the same escape hatch for a cursor that has quietly gone stale
  // rather than missing: the delta filter compares against a row's own
  // `updated_at`, and a caller that finds itself with cached content but nothing
  // for today despite that (`comingSoon` in `(tabs)/index.tsx`) cannot tell
  // "the round really ended" from "something this device cannot see changed" —
  // so it asks for everything once rather than trusting the cursor forever.
  const cached = await db.getFirstAsync<{ n: number }>('select count(*) as n from devotion_days')
  const stored = cached?.n ?? 0
  const since = stored > 0 && !full ? await getMeta(META_LAST_PULL) : null
  if (stored === 0) log.info('sync', 'no content cached; pulling everything')
  else if (full) log.info('sync', 'forcing a full pull')

  const { data, error } = await supabase.rpc('pull_content', { p_since: since })
  if (error) throw error

  /*
   * Prayer sessions come from their own function rather than `pull_content`, which
   * carries the ministry's content and this does not — it is the member's own record
   * and belongs to nobody else.
   */
  const { data: prayer, error: prayerError } = await supabase.rpc('pull_prayer_sessions', {
    p_since: since,
  })
  if (prayerError) {
    // Not fatal. Content is what the app needs to be usable; a missing prayer
    // history is a gap in a screen, not a broken app.
    log.info('sync', 'prayer sessions did not pull', { message: prayerError.message })
  } else {
    await storePulled((prayer ?? []) as PrayerSessionRow[])
  }

  await pullReaderData()
  await pullNotesData()

  const payload = data as {
    server_time: string
    today: string
    rounds: Row[]
    books: Row[]
    days: Row[]
    summary_questions: Row[]
    completions: Row[]
    reflections: Row[]
    favorites: Row[]
    streak: Row | null
  }

  log.info('sync', 'server returned', {
    days: payload.days?.length ?? 0,
    books: payload.books?.length ?? 0,
    rounds: payload.rounds?.length ?? 0,
    completions: payload.completions?.length ?? 0,
  })

  let count = 0

  // Deliberately not wrapped in a transaction. An interrupted pull leaving some
  // rows behind is harmless — every statement is an upsert and the next pull
  // repeats them. Losing the whole batch while still advancing the cursor is not
  // harmless, and that is what a rolled-back transaction did here.
  {
    for (const r of payload.rounds ?? []) {
      await db.runAsync(
        `insert into rounds (id, phase_code, round_code, main_verse_en, main_verse_am,
           starts_on, status, updated_at)
         values (?, ?, ?, ?, ?, ?, ?, ?)
         on conflict(id) do update set
           phase_code = excluded.phase_code, round_code = excluded.round_code,
           main_verse_en = excluded.main_verse_en, main_verse_am = excluded.main_verse_am,
           starts_on = excluded.starts_on, status = excluded.status,
           updated_at = excluded.updated_at`,
        str(r.id), str(r.phase_code), str(r.round_code), str(r.main_verse_en),
        str(r.main_verse_am), str(r.starts_on), str(r.status), str(r.updated_at),
      )
      count++
    }

    for (const b of payload.books ?? []) {
      await db.runAsync(
        `insert into books (id, round_id, sequence, source_id, title_en, title_am,
           status, updated_at)
         values (?, ?, ?, ?, ?, ?, ?, ?)
         on conflict(id) do update set
           round_id = excluded.round_id, sequence = excluded.sequence,
           source_id = excluded.source_id, title_en = excluded.title_en,
           title_am = excluded.title_am, status = excluded.status,
           updated_at = excluded.updated_at`,
        str(b.id), str(b.round_id), num(b.sequence), str(b.source_id), str(b.title_en),
        str(b.title_am), str(b.status), str(b.updated_at),
      )
      count++
    }

    for (const d of payload.days ?? []) {
      // A locked (not-yet-arrived) day's payload carries only id/book_id/day_number/
      // kind/topic/scheduled_date/updated_at/locked — the not-null content columns
      // need a real value regardless, not the `null` `str()` gives an absent field.
      await db.runAsync(
        `insert into devotion_days (id, book_id, day_number, kind, topic_en, topic_am,
           purpose_en, purpose_am, prayer_en, prayer_am, passage, key_verses, cross_refs,
           expected_seconds, scheduled_date, locked, updated_at)
         values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         on conflict(id) do update set
           book_id = excluded.book_id, day_number = excluded.day_number,
           kind = excluded.kind, topic_en = excluded.topic_en, topic_am = excluded.topic_am,
           purpose_en = excluded.purpose_en, purpose_am = excluded.purpose_am,
           prayer_en = excluded.prayer_en, prayer_am = excluded.prayer_am,
           passage = excluded.passage, key_verses = excluded.key_verses,
           cross_refs = excluded.cross_refs, expected_seconds = excluded.expected_seconds,
           scheduled_date = excluded.scheduled_date, locked = excluded.locked,
           updated_at = excluded.updated_at`,
        str(d.id), str(d.book_id), num(d.day_number), str(d.kind), str(d.topic_en),
        str(d.topic_am), str(d.purpose_en) ?? '', str(d.purpose_am) ?? '',
        str(d.prayer_en) ?? '', str(d.prayer_am) ?? '', json(d.passage),
        json(d.key_verses) ?? '[]', json(d.cross_refs) ?? '[]',
        num(d.expected_seconds), str(d.scheduled_date), d.locked ? 1 : 0, str(d.updated_at),
      )
      count++
    }

    for (const q of payload.summary_questions ?? []) {
      await db.runAsync(
        `insert into summary_questions (id, book_id, ordinal, question_en, question_am)
         values (?, ?, ?, ?, ?)
         on conflict(id) do update set
           book_id = excluded.book_id, ordinal = excluded.ordinal,
           question_en = excluded.question_en, question_am = excluded.question_am`,
        str(q.id), str(q.book_id), num(q.ordinal), str(q.question_en), str(q.question_am),
      )
      count++
    }

    // The server's own record of progress replaces ours. Anything still in the
    // outbox is re-applied on the next flush, so nothing is lost by trusting it.
    for (const c of payload.completions ?? []) {
      await db.runAsync(
        `insert into day_completions (devotion_day_id, method, counted_for_streak,
           completed_at, reading_seconds, scroll_depth, pending)
         values (?, ?, ?, ?, ?, ?, 0)
         on conflict(devotion_day_id) do update set
           method = excluded.method, counted_for_streak = excluded.counted_for_streak,
           completed_at = excluded.completed_at, reading_seconds = excluded.reading_seconds,
           scroll_depth = excluded.scroll_depth, pending = 0`,
        str(c.devotion_day_id), str(c.method), c.counted_for_streak ? 1 : 0,
        str(c.completed_at), num(c.reading_seconds), num(c.scroll_depth),
      )
      count++
    }

    for (const f of payload.reflections ?? []) {
      await db.runAsync(
        `insert into reflections (devotion_day_id, question_ordinal, body, updated_at, pending)
         values (?, ?, ?, ?, 0)
         on conflict(devotion_day_id, question_ordinal) do update set
           body = excluded.body, updated_at = excluded.updated_at, pending = 0
         where excluded.updated_at > reflections.updated_at`,
        str(f.devotion_day_id), num(f.question_ordinal), str(f.body), str(f.updated_at),
      )
      count++
    }

    for (const v of payload.favorites ?? []) {
      await db.runAsync(
        `insert into favorites (devotion_day_id, pending) values (?, 0)
         on conflict(devotion_day_id) do update set pending = 0`,
        str(v.devotion_day_id),
      )
      count++
    }
  }

  // Advance the cursor only after the writes above have completed. It is a promise
  // that the data is stored, and must never be made before it is true.
  await setMeta(META_LAST_PULL, payload.server_time)
  await setMeta(META_SERVER_TIME, payload.server_time)
  await setMeta(META_TODAY, payload.today)
  // The server's own streak row, kept for the numbers only it knows — repair
  // credits cannot be derived from local rows.
  if (payload.streak) await setMeta(META_STREAK, JSON.stringify(payload.streak))

  log.info('sync', `pulled ${count} row(s)`, { today: payload.today, since })
  return count
}

type Row = Record<string, unknown>

const str = (v: unknown): string | null => (v === null || v === undefined ? null : String(v))
const num = (v: unknown): number => (v === null || v === undefined ? 0 : Number(v))
const json = (v: unknown): string | null =>
  v === null || v === undefined ? null : JSON.stringify(v)


const META_READER_PULL = 'reader_last_pull'

/**
 * Brings the phone's highlights and bookmarks level with the account's, removals included. It
 * runs after the flush, so anything made here has already gone up and won or lost on its own
 * timestamp; whatever the server holds that this phone lacks is added, and whatever it has
 * removed is removed. A failure is not fatal — it is a gap in a screen, not a broken app — and a
 * server without the migration simply has nothing to say.
 */
async function pullReaderData(): Promise<void> {
  const since = await getMeta(META_READER_PULL)
  const { data, error } = await supabase.rpc('pull_reader_data', { p_since: since })
  if (error) {
    log.info('sync', 'reader marks did not pull', { message: error.message })
    return
  }

  const result = data as {
    server_time: string
    highlights: Array<{ book: number; chapter: number; verse: number; color?: string; deleted: boolean }>
    bookmarks: Array<{ book: number; chapter: number; deleted: boolean; updated_at: string }>
  }
  const db = await getDatabase()

  for (const h of result.highlights ?? []) {
    if (h.deleted) {
      await db.runAsync('delete from highlights where book = ? and chapter = ? and verse = ?', h.book, h.chapter, h.verse)
    } else {
      // Replaced, not ignored: a recolour made on another phone has to change this one.
      await db.runAsync(
        `insert into highlights (book, chapter, verse, color) values (?, ?, ?, ?)
         on conflict(book, chapter, verse) do update set color = excluded.color`,
        h.book, h.chapter, h.verse, asHighlightColour(h.color),
      )
    }
  }
  for (const b of result.bookmarks ?? []) {
    if (b.deleted) {
      await db.runAsync('delete from bookmarks where book = ? and chapter = ?', b.book, b.chapter)
    } else {
      await db.runAsync(
        'insert or ignore into bookmarks (book, chapter, created_at) values (?, ?, ?)',
        b.book, b.chapter, b.updated_at,
      )
    }
  }

  if (result.server_time) await setMeta(META_READER_PULL, result.server_time)
}

const META_NOTES_PULL = 'notes_last_pull'

interface PulledFolder { id: string; name: string; deleted: boolean; created_at: string; updated_at: string }
interface PulledNote {
  id: string
  kind: string
  body: string
  devotion_day_id: string | null
  book: number | null
  chapter: number | null
  verse_start: number | null
  verse_end: number | null
  folder_id: string | null
  deleted: boolean
  created_at: string
  updated_at: string
}

/**
 * Brings the phone's notes and folders level with the account's, removals included.
 *
 * Last write wins, per row, on `updated_at`: a row the phone has changed more recently is kept,
 * and a row that is still waiting in the outbox is left strictly alone, since the server has not
 * heard of the change yet and its copy is the older one. A failure is not fatal, and a server
 * without the migration simply has nothing to say.
 */
async function pullNotesData(): Promise<void> {
  const since = await getMeta(META_NOTES_PULL)
  const { data, error } = await supabase.rpc('pull_notes_data', { p_since: since })
  if (error) {
    log.info('sync', 'notes did not pull', { message: error.message })
    return
  }

  const result = data as { server_time: string; folders: PulledFolder[]; notes: PulledNote[] }
  const db = await getDatabase()

  const queued = new Set<string>()
  for (const item of await pending(1000)) {
    if (item.entity === 'note' || item.entity === 'note_folder') {
      queued.add(String((item.payload as { id?: string }).id ?? ''))
    }
  }

  for (const f of result.folders ?? []) {
    if (queued.has(f.id)) continue
    const mine = await db.getFirstAsync<{ updated_at: string }>('select updated_at from note_folders where id = ?', f.id)
    if (mine && mine.updated_at >= f.updated_at) continue
    if (f.deleted) {
      await db.runAsync('delete from note_folders where id = ?', f.id)
    } else {
      await db.runAsync(
        `insert into note_folders (id, name, created_at, updated_at) values (?, ?, ?, ?)
         on conflict(id) do update set name = excluded.name, updated_at = excluded.updated_at`,
        f.id, f.name, f.created_at, f.updated_at,
      )
    }
  }

  for (const n of result.notes ?? []) {
    if (queued.has(n.id)) continue
    const mine = await db.getFirstAsync<{ updated_at: string }>('select updated_at from notes where id = ?', n.id)
    if (mine && mine.updated_at >= n.updated_at) continue
    if (n.deleted) {
      await db.runAsync('delete from notes where id = ?', n.id)
    } else {
      await db.runAsync(
        `insert into notes (id, kind, body, devotion_day_id, book, chapter, verse_start, verse_end,
           folder_id, created_at, updated_at)
         values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         on conflict(id) do update set
           body = excluded.body, folder_id = excluded.folder_id, book = excluded.book,
           chapter = excluded.chapter, verse_start = excluded.verse_start,
           verse_end = excluded.verse_end, updated_at = excluded.updated_at`,
        n.id, n.kind, n.body, n.devotion_day_id, n.book, n.chapter, n.verse_start, n.verse_end,
        n.folder_id, n.created_at, n.updated_at,
      )
    }
  }

  if (result.server_time) await setMeta(META_NOTES_PULL, result.server_time)
}
