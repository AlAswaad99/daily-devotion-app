import { db, recordRevision } from './db'

/**
 * What a leader sees of a round, and the actions on it.
 *
 * Under the hood a round carries a status, a queue position and dates. A leader only ever meets three
 * states, derived here once so no page re-derives them differently:
 *
 *   prepared   being written; members cannot see it, and it has no dates
 *   scheduled  in the schedule; its days reach members as their dates arrive
 *   finished   its last day has gone by
 *
 * `hidden` is the legacy archived state, kept only so old rounds can be found and run again.
 */
export type RoundState = 'prepared' | 'scheduled' | 'finished' | 'hidden'

export interface RoundFacts {
  status: 'draft' | 'published' | 'archived'
  queue_position: number | null
  lastDate: string | null
}

export function roundState(round: RoundFacts, today: string): RoundState {
  if (round.status === 'archived') return 'hidden'
  if (round.status === 'draft' || round.queue_position === null) {
    // Published before the queue existed and not yet moved into it still reads as live or past.
    if (round.status === 'published' && round.lastDate) {
      return round.lastDate < today ? 'finished' : 'scheduled'
    }
    return 'prepared'
  }
  return round.lastDate !== null && round.lastDate < today ? 'finished' : 'scheduled'
}

const ORDINALS = ['', '1st', '2nd', '3rd']
const ordinal = (n: number) => ORDINALS[n] ?? `${n}th`

/** Titles from older "archive" clicks carry a marker in the text itself; it is shown as a label instead. */
export const cleanTitle = (title: string): string => title.replace(/ \(Archived\)$/, '')

/**
 * "Round 4 — Ruth, Psalms", or "Round 7 — Ruth (2nd run)". Only live books are named, and at most
 * three, so a long round does not become a paragraph. `phase` is passed only when two rounds would
 * otherwise share a number.
 */
export function roundName(
  round: { round_code: string; run_number?: number },
  bookTitles: string[],
  phase?: string,
): string {
  const number = String(Number(round.round_code) || round.round_code)
  const titles = [...new Set(bookTitles.map(cleanTitle).filter(Boolean))]
  const shown = titles.slice(0, 3).join(', ') + (titles.length > 3 ? ` +${titles.length - 3} more` : '')
  const run = (round.run_number ?? 1) > 1 ? ` (${ordinal(round.run_number!)} run)` : ''
  const label = phase ? `Phase ${Number(phase) || phase} · Round ${number}` : `Round ${number}`
  return `${label}${shown ? ` — ${shown}` : ''}${run}`
}

/** The database words its refusals for people; keep the sentence, drop the code prefix. */
export const explain = (error: { message: string } | null): string | null =>
  error ? error.message.replace(/^.*?:\s*/, '') : null

/** A day with nothing in one of its two languages. Mirrors the day editor's own "Incomplete". */
export function isIncomplete(day: {
  kind?: string
  topic_en?: string
  topic_am?: string
  purpose_en?: string
  purpose_am?: string
}): boolean {
  if (!day.topic_en?.trim() || !day.topic_am?.trim()) return true
  if (day.kind === 'summary') return false
  return !day.purpose_en?.trim() || !day.purpose_am?.trim()
}

export const dayAfter = (iso: string | null): string | null => {
  if (!iso) return null
  const d = new Date(`${iso}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + 1)
  return d.toISOString().slice(0, 10)
}

/** Add a round to the end of the schedule. This is also the moment it goes live. */
export async function scheduleRound(
  round: { id: string; church_id: string },
  authorId: string,
  options: { startNotBefore?: string | null; gapDays?: number } = {},
): Promise<{ error: string | null; firstDate?: string; lastDate?: string }> {
  const { data, error } = await db.rpc('schedule_round', {
    p_round: round.id,
    p_start_not_before: options.startNotBefore ?? null,
    p_gap_days: options.gapDays ?? 0,
  })
  if (error) return { error: explain(error) }
  await recordRevision({
    churchId: round.church_id,
    entityType: 'round',
    entityId: round.id,
    status: 'published',
    authorId,
    payload: { action: 'scheduled' },
  })
  const result = data as { first_date: string; last_date: string }
  return { error: null, firstDate: result.first_date, lastDate: result.last_date }
}

export async function unscheduleRound(
  round: { id: string; church_id: string },
  authorId: string,
): Promise<string | null> {
  const { error } = await db.rpc('unschedule_round', { p_round: round.id })
  if (error) return explain(error)
  await recordRevision({
    churchId: round.church_id,
    entityType: 'round',
    entityId: round.id,
    status: 'draft',
    authorId,
    payload: { action: 'removed from schedule' },
  })
  return null
}

export async function moveRound(roundId: string, toPosition: number): Promise<string | null> {
  const { error } = await db.rpc('move_round', { p_round: roundId, p_to: toPosition })
  return explain(error)
}

export async function setRoundTiming(
  roundId: string,
  gapDays: number,
  startNotBefore: string | null,
): Promise<string | null> {
  const { error } = await db.rpc('set_round_timing', {
    p_round: roundId,
    p_gap_days: gapDays,
    p_start_not_before: startNotBefore,
  })
  return explain(error)
}

/** A fresh copy of a round as a draft. The first run, and everyone's history on it, is untouched. */
export async function repeatRound(roundId: string): Promise<{ error: string | null; id?: string }> {
  const { data, error } = await db.rpc('repeat_round', { p_round: roundId })
  if (error) return { error: explain(error) }
  return { error: null, id: data as string }
}
