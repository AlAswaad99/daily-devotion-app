import { STREAK_MILESTONES, STREAK_STARTS_AT, type StreakSummary } from '@abide/domain'
import { missedRun, streakStage, streakState, type StreakStage, type StreakState } from './streak-stage'

/**
 * What the streak screen and the end-of-devotion moment say, decided from a `StreakSummary` alone.
 *
 * Pure, so the real screens and the developer Streak lab read the very same answers — the lab is a
 * way of looking at these functions, not a copy of them. docs/STREAK.md describes each case.
 */

export interface StreakFace {
  stage: StreakStage
  /** The flame's mood. */
  flame: StreakState
  /** The big number: the streak, the held streak, or the days built so far. */
  number: number
  /** A held number is shown greyed — it is not the streak yet, only what a restore would save. */
  muted: boolean
  /** Whether the number counts days toward a streak rather than a streak. */
  progress: boolean
  /** Variables for `STREAK_COPY` and the strings around it. */
  vars: Record<string, string | number>
}

const days = (n: number) => (n === 1 ? '1 day' : `${n} days`)

export function streakFace(streak: StreakSummary | null, today: string | null): StreakFace {
  const stage = streakStage(streak)
  const run = streak?.run ?? 0
  const left = Math.max(0, STREAK_STARTS_AT - run)
  const held = streak?.held ?? null
  const missed = held ? held.missedDays : missedRun(streak, today)

  const number =
    stage === 'streak' ? streak!.current : stage === 'held' ? held!.number : stage === 'building' ? run : 0

  return {
    stage,
    flame: streakState(streak),
    number,
    muted: stage === 'held',
    progress: stage === 'building',
    vars: {
      count: streak?.current ?? 0,
      run,
      left,
      more: left === 1 ? 'one more day' : `${left} more days`,
      number: held?.number ?? 0,
      best: streak?.best ?? 0,
      missed,
      missedText: days(missed),
      remaining: streak?.restores.remaining ?? 0,
      total: streak?.restores.total ?? 0,
    },
  }
}

/**
 * What to celebrate when a devotion has just been finished.
 *
 * - `building`   another of the first six straight days
 * - `unlocked`   the seventh: the streak begins (and, the first time in a round, its restores)
 * - `streak`     a day on a running streak
 * - `milestone`  14, 30, 50 or 100
 * - `restored`   a held streak was restored
 *
 * `scale` is how big the celebration is, 0 to 3, so the effects have one number to read.
 */
export interface StreakMoment {
  kind: 'building' | 'unlocked' | 'streak' | 'milestone' | 'restored'
  /** What the number was, and what it is now: the thing that rolls. */
  from: number
  to: number
  scale: 0 | 1 | 2 | 3
  /** The restores this round has, for the moments that mention them. */
  total: number
  remaining: number
  /** Whether this moment is the first time the round's restores are available. */
  restoresJustUnlocked: boolean
}

/** The number a summary shows as its streak, or its progress toward one. */
const shown = (s: StreakSummary) => (s.current > 0 ? s.current : s.run)

export function streakMoment(before: StreakSummary | null, after: StreakSummary | null): StreakMoment | null {
  if (!after) return null
  const from = before ? shown(before) : 0
  const to = shown(after)
  if (to <= from) return null

  const justUnlocked = after.restores.unlocked && !(before?.restores.unlocked ?? false)
  const base = { from, to, total: after.restores.total, remaining: after.restores.remaining, restoresJustUnlocked: justUnlocked }

  if (after.current === 0) return { kind: 'building', scale: 0, ...base }
  if (!before || before.current === 0) return { kind: 'unlocked', scale: 3, ...base }
  if (STREAK_MILESTONES.includes(after.current)) {
    return { kind: 'milestone', scale: after.current >= 30 ? 3 : 2, ...base }
  }
  return { kind: 'streak', scale: 1, ...base }
}

/** What restoring the held streak celebrates. */
export function restoredMoment(after: StreakSummary, from: number): StreakMoment {
  return {
    kind: 'restored',
    from,
    to: after.current,
    scale: 2,
    total: after.restores.total,
    remaining: after.restores.remaining,
    restoresJustUnlocked: false,
  }
}
