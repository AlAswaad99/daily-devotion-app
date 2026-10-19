import type { IsoDate } from './ids.ts'
import type { CompletionMethod } from './enums.ts'

/**
 * The streak — the rules in one place. The full write-up, with every case and a worked example
 * for each, is `docs/STREAK.md`; the tests in `test/streak.test.ts` are those same examples.
 *
 * - The streak counts consecutive **scheduled devotion days**, not calendar days: a date with no
 *   scheduled day is skipped, not broken.
 * - It **starts at seven**. Days one to six are progress toward a streak, not a streak.
 * - Once a member has seven straight days in a round, the round gives them a pool of **restores**,
 *   15% of the round's days rounded up. A restore forgives one missed day outright.
 * - After a miss the old streak is **held** while the restores can still cover the gap.
 *
 * This module is pure and is the client's optimistic answer. The server recomputes the same thing
 * from the same inputs and its answer wins — see `recompute_streak()` in the migrations, which
 * mirrors this algorithm exactly.
 */

/** Straight days before a run becomes a streak, and before a round hands out its restores. */
export const STREAK_STARTS_AT = 7

/** A round's restore pool, as a percentage of the round's days. */
export const RESTORE_PERCENT = 15

/** The streak numbers worth a bigger celebration. 7 is also the moment the streak is unlocked. */
export const STREAK_MILESTONES: readonly number[] = [7, 14, 30, 50, 100]

/** 15% of the round's days, rounded up: a 53-day round gives 8, a 60-day round gives 9. */
export const restorePoolSize = (roundDays: number): number =>
  roundDays <= 0 ? 0 : Math.ceil((roundDays * RESTORE_PERCENT) / 100)

export interface ScheduledDay {
  id: string
  date: IsoDate
  /**
   * The round the day belongs to. Restores are per round, so the pool needs it; a caller with no
   * rounds (a test, an old fixture) can leave it out and every day shares one round.
   */
  roundId?: string | null
}

export interface CompletionInput {
  devotionDayId: string
  method: CompletionMethod
}

export interface StreakInput {
  /**
   * Every scheduled day the user can see, before the join date and after today included: the
   * round's size is the whole round's, not just what has happened. Order does not matter.
   */
  scheduled: ScheduledDay[]
  completions: CompletionInput[]
  /** Days scheduled before this are pre-join: readable, but outside streak math. */
  joinedOn: IsoDate
  /** Today in EAT, never the device's own zone. */
  today: IsoDate
}

/** The current round's restores. */
export interface RestorePool {
  /** The round today (or the latest day) belongs to. */
  roundId: string | null
  /** Every scheduled day of that round, summary days included. */
  roundDays: number
  /** 15% of `roundDays`, rounded up — what the round gives once it unlocks. */
  total: number
  /** The member has had seven straight days in this round (or arrived on a streak of seven). */
  unlocked: boolean
  /** Restores spent in this round. */
  used: number
  /** What can still be spent: 0 until unlocked. */
  remaining: number
}

/** A streak that a restore can still save. */
export interface HeldStreak {
  /** The streak that was running before the miss. */
  number: number
  /** What the streak becomes if restored: the old run, the forgiven days, and everything since. */
  restoredTo: number
  /** The days a restore forgives, which is also what it costs. */
  missedDays: number
  dates: IsoDate[]
  dayIds: string[]
}

export interface StreakSummary {
  /** The streak number: the run of straight days once it has reached seven, otherwise 0. */
  current: number
  /** The run of straight days ending now, whether or not it is a streak yet: 0 to 6 is progress. */
  run: number
  /** The longest streak, ignoring runs that never reached seven. */
  best: number
  lastCountedDate: IsoDate | null
  /** Scheduled days before today, in range, with no completion that counts. */
  missedDates: IsoDate[]
  todayDayId: string | null
  todayComplete: boolean
  restores: RestorePool
  /** A missed streak the member can still restore, or null. */
  held: HeldStreak | null
}

/** Backfilling marks a day read everywhere it is shown; only these restore a streak. */
export const countsForStreak = (method: CompletionMethod): boolean => method !== 'backfill'

const NO_ROUND = ''

export function computeStreak(input: StreakInput): StreakSummary {
  const { joinedOn, today } = input
  const roundOf = (d: ScheduledDay): string => d.roundId ?? NO_ROUND

  // Pre-join days are excluded from all math, and future days have not happened.
  const days = input.scheduled
    .filter((d) => d.date >= joinedOn && d.date <= today)
    .sort((a, b) => a.date.localeCompare(b.date))

  const counted = new Set(
    input.completions.filter((c) => countsForStreak(c.method)).map((c) => c.devotionDayId),
  )
  const restored = new Set(
    input.completions.filter((c) => c.method === 'repair').map((c) => c.devotionDayId),
  )

  // The length of the run of counted days ending at each day (0 for a day that did not count).
  const runLen: number[] = []
  let best = 0
  let lastCountedDate: IsoDate | null = null
  const missedDates: IsoDate[] = []

  for (const [i, day] of days.entries()) {
    if (counted.has(day.id)) {
      runLen[i] = (i > 0 ? runLen[i - 1]! : 0) + 1
      best = Math.max(best, runLen[i]!)
      lastCountedDate = day.date
    } else {
      runLen[i] = 0
      // Today is still open: not completed yet is not the same as missed.
      if (day.date < today) missedDates.push(day.date)
    }
  }

  const todayDay = days.at(-1)?.date === today ? days.at(-1)! : null
  const todayComplete = todayDay !== null && counted.has(todayDay.id)

  // An uncompleted today does not break anything — the day has not ended — so it is left out of
  // everything that looks back from now.
  const closed = todayDay !== null && !todayComplete ? days.slice(0, -1) : days

  let run = 0
  while (run < closed.length && counted.has(closed[closed.length - 1 - run]!.id)) run += 1

  // ---- the current round, and its restores
  const current = days.at(-1)
  const roundId = current ? roundOf(current) : null
  const inRound = roundId === null ? [] : input.scheduled.filter((d) => roundOf(d) === roundId)
  const roundDays = inRound.length
  const total = restorePoolSize(roundDays)

  let unlocked = false
  if (roundId !== null) {
    // Seven straight days with the seventh in this round…
    unlocked = days.some((d, i) => roundOf(d) === roundId && counted.has(d.id) && runLen[i]! >= STREAK_STARTS_AT)
    // …or a streak of seven already running when the round began: the pool is there on day one.
    if (!unlocked) {
      const firstDate = inRound.reduce((min, d) => (d.date < min ? d.date : min), inRound[0]!.date)
      const f = days.findIndex((d) => roundOf(d) === roundId)
      if (f > 0 && days[f]!.date === firstDate) {
        unlocked = counted.has(days[f - 1]!.id) && runLen[f - 1]! >= STREAK_STARTS_AT
      }
    }
  }
  const used = days.filter((d) => roundOf(d) === roundId && restored.has(d.id)).length
  const remaining = unlocked ? Math.max(0, total - used) : 0

  // ---- a streak that can still be saved
  //
  // Walk back from now, over the run just read, then over each gap of missed days and the run
  // before it, until reaching a run that was a streak (seven or more). The gaps passed on the way
  // are what a restore has to cover — all of them, all inside this round, within what is left.
  let held: HeldStreak | null = null
  {
    let i = closed.length - run - 1
    let cost = 0
    const gapDays: ScheduledDay[] = []
    while (i >= 0) {
      const gap: ScheduledDay[] = []
      while (i >= 0 && !counted.has(closed[i]!.id)) gap.push(closed[i--]!)
      if (gap.some((g) => roundOf(g) !== roundId)) break
      cost += gap.length
      gapDays.push(...gap)
      if (cost > remaining) break

      let before = 0
      while (i >= 0 && counted.has(closed[i]!.id)) {
        before += 1
        i -= 1
      }
      if (before === 0) break
      if (before >= STREAK_STARTS_AT) {
        const dated = gapDays.slice().sort((a, b) => a.date.localeCompare(b.date))
        held = {
          number: before,
          restoredTo: closed.length - (i + 1),
          missedDays: cost,
          dates: dated.map((g) => g.date),
          dayIds: dated.map((g) => g.id),
        }
        break
      }
    }
  }

  return {
    current: run >= STREAK_STARTS_AT ? run : 0,
    run,
    best: best >= STREAK_STARTS_AT ? best : 0,
    lastCountedDate,
    missedDates,
    todayDayId: todayDay?.id ?? null,
    todayComplete,
    restores: { roundId, roundDays, total, unlocked, used, remaining },
    held,
  }
}
