/**
 * The fixtures both streak engines are held to: the TypeScript one in src/streak.ts and the SQL
 * one in `recompute_streak`. Shared so the parity test and any other harness read the same list.
 */
/**
 * A scenario is a pattern, oldest day first and ending today, in the notation of
 * test/streak.test.ts: R read, x restored, b backfilled, . missed, _ today not read yet.
 * `rounds` cuts the days into rounds (days past the pattern are still to come); `joinedAt` is the
 * index of the first day the member could have counted.
 */
export interface Scenario {
  name: string
  pattern: string
  rounds?: number[]
  joinedAt?: number
}

export const scenarios: Scenario[] = [
  { name: 'a clean five-day run: still building', pattern: 'RRRRR' },
  { name: 'seven straight days: a streak', pattern: 'RRRRRRR', rounds: [53] },
  { name: 'today still open', pattern: 'RRRRRRR_', rounds: [53] },
  { name: 'a miss while building', pattern: 'RRRRR.RR', rounds: [53] },
  { name: 'nothing completed at all', pattern: '____' },
  { name: 'only today after a long lapse', pattern: '.....R' },
  { name: 'held after one miss', pattern: 'RRRRRRRRRR.R', rounds: [53] },
  { name: 'held before today is read', pattern: 'RRRRRRRRRR._', rounds: [53] },
  { name: 'restored', pattern: 'RRRRRRRRRRxR', rounds: [53] },
  { name: 'held, with a new run of eight', pattern: 'RRRRRRRRRR.RRRRRRRR', rounds: [53] },
  { name: 'a gap the pool covers exactly', pattern: 'RRRRRRR..._', rounds: [20] },
  { name: 'a gap one day too big', pattern: 'RRRRRRR...._', rounds: [20] },
  { name: 'all the restores spent', pattern: 'RRRRRRRxRxRx._', rounds: [20] },
  { name: 'two gaps in one chain', pattern: 'RRRRRRRRRR.RR.R', rounds: [53] },
  { name: 'a newer streak replaces an older held one', pattern: 'RRRRRRRRRR.RRRRRRR.R', rounds: [53] },
  { name: 'a day read late is still missed', pattern: 'RRRRRRRRRRbR', rounds: [53] },
  { name: 'a streak arrives in a new round', pattern: 'RRRRRRR_', rounds: [7, 40] },
  { name: 'and misses its first day', pattern: 'RRRRRRR._', rounds: [7, 40] },
  { name: 'a broken streak arrives in a new round', pattern: 'RRRRRRR.R_', rounds: [8, 40] },
  { name: 'a gap in an earlier round cannot be restored', pattern: 'RRRRRRRRRR.RRRRRRRR', rounds: [11, 40] },
  { name: 'a gap across the boundary cannot be restored', pattern: 'RRRRRRRRR..RRRRRRRRR', rounds: [10, 40] },
  { name: 'the first day of a round can be restored', pattern: 'RRRRRRRR.RR', rounds: [8, 40] },
  { name: 'spent restores do not follow into a new round', pattern: 'RRRRRRRxRxRxRRRRRRRRRRRRRRR_', rounds: [20, 40] },
  { name: 'a late joiner starts from their join date', pattern: 'RRRRRRR', rounds: [53], joinedAt: 2 },
  { name: 'best survives the run collapsing', pattern: 'RRRRRRRRRR....R', rounds: [20] },
]
