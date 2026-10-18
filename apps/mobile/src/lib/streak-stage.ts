import type { StreakSummary } from '@abide/domain'

/**
 * Where the member is with their streak, in words and in the flame's mood. Pure and free of the
 * app's storage, so the Streak screen, the lab and the tests all read the same answer.
 */

export type StreakState = 'strong' | 'low' | 'out'

/**
 * Where the member is with their streak, in words rather than in colour:
 *
 * - `none`     nothing read yet, and nothing missed
 * - `building` one to six straight days: progress, not yet a streak
 * - `streak`   seven or more straight days
 * - `held`     a streak that was missed and can still be restored
 * - `out`      a streak, or the days toward one, lost with nothing to bring it back
 */
export type StreakStage = 'none' | 'building' | 'streak' | 'held' | 'out'

export function streakStage(streak: StreakSummary | null): StreakStage {
  if (!streak) return 'none'
  if (streak.current > 0) return 'streak'
  if (streak.held) return 'held'
  if (streak.run > 0) return 'building'
  /*
   * "Out" is for a streak that was lost. Someone who never reached seven days has nothing to
   * mourn, and telling them a flame "has gone out" on a day-two miss is the app's harshest
   * words spent on its newest member; they are simply at the beginning again.
   */
  return streak.missedDates.length > 0 && streak.best > 0 ? 'out' : 'none'
}

/**
 * The streak as a mood, for the mascot and the flame.
 *
 * A live streak is strong; a held one, or days still being built toward one, is fading — the flame
 * is small but not out; and one with nothing behind it is out. The boundary for "out" is the point
 * where the app stops being able to offer a way back, not a day count.
 */
export function streakState(streak: StreakSummary | null): StreakState {
  const stage = streakStage(streak)
  if (stage === 'streak') return 'strong'
  /*
   * A member who has never read is not "out" — nothing has gone out. But the design has no fourth
   * state, and a sad mascot is the wrong greeting for day one, so a fresh account reads as fading
   * rather than extinguished.
   */
  return stage === 'out' ? 'out' : 'low'
}

/**
 * The scheduled days missed since the last one that counted — what the fading and out copy counts.
 *
 * Counted in scheduled days, the streak's own unit, not calendar days: a date with nothing
 * scheduled is skipped rather than broken, so walking back through the calendar stopped at it and
 * could say "0 days without a devotion" over a real gap. `today` is kept so callers need not change.
 */
export function missedRun(streak: StreakSummary | null, _today: string | null): number {
  if (!streak) return 0
  const last = streak.lastCountedDate
  return streak.missedDates.filter((date) => last === null || date > last).length
}
