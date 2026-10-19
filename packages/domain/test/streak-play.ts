import { computeStreak, type CompletionInput, type ScheduledDay } from '../src/streak.ts'
import type { IsoDate } from '../src/ids.ts'

const d = (s: string) => s as IsoDate

/**
 * The worked examples of docs/STREAK.md, as tests. A day is one character, oldest first, and the
 * last character is today:
 *
 *   R  read on its own day (counts)        x  restored (counts, and spent a restore)
 *   .  missed                              b  read late, backfilled (does not count)
 *   _  today, not read yet (only ever last)
 *
 * `rounds` are the sizes of the rounds the days are cut into; days past the pattern are the rest
 * of the last round, still to come. Without it the whole pattern is one round.
 */
export const dateOf = (index: number): IsoDate => {
  const date = new Date('2026-03-01T00:00:00Z')
  date.setUTCDate(date.getUTCDate() + index)
  return d(date.toISOString().slice(0, 10))
}

export function play(pattern: string, options: { rounds?: number[]; joinedOn?: IsoDate } = {}) {
  const sizes = options.rounds ?? [pattern.length]
  const scheduled: ScheduledDay[] = []
  sizes.forEach((size, round) => {
    for (let i = 0; i < size; i++) {
      scheduled.push({ id: `d${scheduled.length + 1}`, date: dateOf(scheduled.length), roundId: `r${round + 1}` })
    }
  })
  const completions: CompletionInput[] = []
  for (const [i, ch] of [...pattern].entries()) {
    const method = ch === 'R' ? 'live' : ch === 'x' ? 'repair' : ch === 'b' ? 'backfill' : null
    if (method) completions.push({ devotionDayId: `d${i + 1}`, method })
  }
  return computeStreak({
    scheduled,
    completions,
    joinedOn: options.joinedOn ?? d('2026-01-01'),
    today: dateOf(pattern.length - 1),
  })
}

