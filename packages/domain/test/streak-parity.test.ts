import { afterAll, describe, expect, it } from 'vitest'
import { Client } from 'pg'
import { computeStreak, type ScheduledDay } from '../src/streak.ts'
import type { CompletionMethod } from '../src/enums.ts'
import type { IsoDate } from '../src/ids.ts'
import { scenarios } from './streak-scenarios.ts'

/**
 * Phase 2's exit criterion: the server-side recomputation agrees with the client
 * every time.
 *
 * Two implementations of the same rules exist by necessity — the client needs an
 * instant optimistic answer, the server needs an authoritative one that a tampered
 * device cannot influence. Two implementations means they can drift, so this runs
 * both over the same fixtures and compares. If `computeStreak` and
 * `recompute_streak` ever disagree, this goes red.
 *
 * Needs the local stack: `pnpm db:start`. Skipped when it is not running, so the
 * unit-test CI job stays fast; the database job sets ABIDE_DB_URL and runs it.
 */
const DB_URL =
  process.env.ABIDE_DB_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres'

/**
 * Connect at module load so the suite can be *skipped*, loudly, rather than passing
 * vacuously when the stack is down — a green tick that proved nothing would be
 * worse than no test at all.
 */
const connect = async (): Promise<Client | null> => {
  const client = new Client({ connectionString: DB_URL, connectionTimeoutMillis: 3000 })
  try {
    await client.connect()
    await client.query('select 1 from streak_state limit 0')
    return client
  } catch {
    await client.end().catch(() => {})
    return null
  }
}

const db = await connect()

const CHURCH = '99999999-9999-4999-8999-999999999999'
const MINISTRY = '88888888-8888-4888-8888-888888888888'
const USER = '77777777-7777-4777-8777-777777777777'

afterAll(async () => {
  await db?.end()
})

const isoAt = (offset: number, today: Date): IsoDate => {
  const d = new Date(today)
  d.setUTCDate(d.getUTCDate() + offset)
  return d.toISOString().slice(0, 10) as IsoDate
}

describe.skipIf(db === null)('client and server streak engines agree', () => {
  it.each(scenarios)('$name', async (scenario) => {
    if (!db) throw new Error('unreachable: suite is skipped without a database')

    await db.query('begin')
    try {
      await db.query(`set local role postgres`)
      await db.query(
        `insert into churches (id, name_en, name_am) values ($1, 'Parity', 'Parity')`,
        [CHURCH],
      )
      await db.query(
        `insert into ministries (id, church_id, name_en, name_am) values ($1, $2, 'P', 'P')`,
        [MINISTRY, CHURCH],
      )
      await db.query(
        `insert into auth.users (id, email, instance_id, aud, role)
         values ($1, 'parity@example.com', '00000000-0000-0000-0000-000000000000',
                 'authenticated', 'authenticated')`,
        [USER],
      )

      const today = new Date(
        (await db.query<{ t: string }>(`select ministry_today()::text as t`)).rows[0]!.t +
          'T00:00:00Z',
      )
      const length = scenario.pattern.length
      const dateAt = (index: number) => isoAt(index - (length - 1), today)
      const joinedOn = dateAt(scenario.joinedAt ?? -100)

      await db.query(
        `insert into profiles (id, church_id, ministry_id, display_name, joined_on)
         values ($1, $2, $3, 'Parity', $4)`,
        [USER, CHURCH, MINISTRY, joinedOn],
      )
      await db.query(`insert into streak_state (user_id) values ($1)`, [USER])

      const scheduled: ScheduledDay[] = []
      for (const [round, size] of (scenario.rounds ?? [length]).entries()) {
        const roundId = (
          await db.query<{ id: string }>(
            `insert into rounds (church_id, ministry_id, phase_code, round_code, starts_on, status)
             values ($1, $2, '99', $3, $4, 'published') returning id`,
            [CHURCH, MINISTRY, String(round + 1), dateAt(scheduled.length)],
          )
        ).rows[0]!.id
        const bookId = (
          await db.query<{ id: string }>(
            `insert into books (church_id, round_id, sequence, source_id, title_en, title_am, status)
             values ($1, $2, 1, 'PARITY', 'Parity', 'Parity', 'published') returning id`,
            [CHURCH, roundId],
          )
        ).rows[0]!.id
        for (let n = 0; n < size; n++) {
          const date = dateAt(scheduled.length)
          const id = (
            await db.query<{ id: string }>(
              `insert into devotion_days
                 (church_id, book_id, day_number, topic_en, topic_am, status, scheduled_date)
               values ($1, $2, $3, 'x', 'x', 'published', $4) returning id`,
              [CHURCH, bookId, n + 1, date],
            )
          ).rows[0]!.id
          scheduled.push({ id, date, roundId })
        }
      }

      const completions: Array<{ devotionDayId: string; method: CompletionMethod }> = []
      for (const [i, ch] of [...scenario.pattern].entries()) {
        const method: CompletionMethod | null =
          ch === 'R' ? 'live' : ch === 'x' ? 'repair' : ch === 'b' ? 'backfill' : null
        if (!method) continue
        const day = scheduled[i]!
        completions.push({ devotionDayId: day.id, method })
        await db.query(
          `insert into day_completions
             (user_id, devotion_day_id, counted_for_streak, method)
           values ($1, $2, $3, $4)`,
          [USER, day.id, method !== 'backfill', method],
        )
      }

      // The server's answer, computed as the user themselves.
      await db.query(`set local role authenticated`)
      await db.query(`select set_config('request.jwt.claims', $1, true)`, [
        JSON.stringify({ sub: USER, role: 'authenticated' }),
      ])
      const server = (
        await db.query<{
          current: number
          run: number
          best: number
          last_counted_date: string | null
          missed_dates: string[]
          restores_unlocked: boolean
          restore_total: number
          restore_used: number
          restore_remaining: number
          held_number: number | null
          held_restored_to: number | null
          held_missed_days: number | null
          held_dates: string[] | null
        }>(
          `select current, run, best, last_counted_date::text as last_counted_date,
                  missed_dates::text[] as missed_dates, restores_unlocked, restore_total,
                  restore_used, restore_remaining, held_number, held_restored_to,
                  held_missed_days, held_dates::text[] as held_dates
           from recompute_streak($1)`,
          [USER],
        )
      ).rows[0]!

      const client = computeStreak({
        scheduled,
        completions,
        joinedOn,
        today: dateAt(length - 1),
      })

      expect({
        current: Number(server.current),
        run: Number(server.run),
        best: Number(server.best),
        lastCountedDate: server.last_counted_date,
        missedDates: server.missed_dates ?? [],
        unlocked: server.restores_unlocked,
        total: Number(server.restore_total),
        used: Number(server.restore_used),
        remaining: Number(server.restore_remaining),
        held:
          server.held_number === null
            ? null
            : {
                number: Number(server.held_number),
                restoredTo: Number(server.held_restored_to),
                missedDays: Number(server.held_missed_days),
                dates: server.held_dates ?? [],
              },
      }).toEqual({
        current: client.current,
        run: client.run,
        best: client.best,
        lastCountedDate: client.lastCountedDate,
        missedDates: client.missedDates,
        unlocked: client.restores.unlocked,
        total: client.restores.total,
        used: client.restores.used,
        remaining: client.restores.remaining,
        held: client.held
          ? {
              number: client.held.number,
              restoredTo: client.held.restoredTo,
              missedDays: client.held.missedDays,
              dates: client.held.dates,
            }
          : null,
      })
    } finally {
      await db.query('rollback')
    }
  })
})
