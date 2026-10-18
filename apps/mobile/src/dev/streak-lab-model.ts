import {
  computeStreak,
  type CompletionInput,
  type IsoDate,
  type ScheduledDay,
  type StreakSummary,
} from '@abide/domain'

/**
 * The Streak lab's world, as data: a string of days and the sizes of the rounds they sit in.
 *
 * The notation is the one `docs/STREAK.md` and the domain tests use, oldest day first and ending
 * today — `R` read, `.` missed, `b` read late (backfilled), `x` restored, `_` today not read yet —
 * so a case in the document can be typed into the lab character for character. Everything here is
 * pure; the screen only draws it, and `computeStreak` — the real rules — answers it.
 */
export interface LabState {
  pattern: string
  /** Round sizes in days, oldest first. Days past the pattern are the rest of the last round. */
  rounds: number[]
}

const BASE = '2026-03-01'
export const LAB_JOINED_ON = '2026-01-01' as IsoDate

export const labDate = (index: number): IsoDate => {
  const d = new Date(`${BASE}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + index)
  return d.toISOString().slice(0, 10) as IsoDate
}

/** The rounds stretched or trimmed so they cover at least the days that have happened. */
function fitRounds(rounds: number[], length: number): number[] {
  const sizes = rounds.length ? [...rounds] : [Math.max(length, 1)]
  const total = sizes.reduce((a, b) => a + b, 0)
  if (total < length) sizes[sizes.length - 1] = sizes[sizes.length - 1]! + (length - total)
  return sizes
}

export function labInput(state: LabState) {
  const length = state.pattern.length
  const scheduled: ScheduledDay[] = []
  fitRounds(state.rounds, length).forEach((size, round) => {
    for (let i = 0; i < size; i++) {
      scheduled.push({ id: `d${scheduled.length + 1}`, date: labDate(scheduled.length), roundId: `r${round + 1}` })
    }
  })
  const completions: CompletionInput[] = []
  for (const [i, ch] of [...state.pattern].entries()) {
    const method = ch === 'R' ? 'live' : ch === 'x' ? 'repair' : ch === 'b' ? 'backfill' : null
    if (method) completions.push({ devotionDayId: `d${i + 1}`, method })
  }
  return { scheduled, completions, joinedOn: LAB_JOINED_ON, today: labDate(length - 1) }
}

export const labSummary = (state: LabState): StreakSummary => computeStreak(labInput(state))

/** Which day of which round today is: "day 12 of 53, round 1". */
export function labWhere(state: LabState): { day: number; of: number; round: number } {
  const sizes = fitRounds(state.rounds, state.pattern.length)
  let left = state.pattern.length
  for (const [i, size] of sizes.entries()) {
    if (left <= size) return { day: left, of: size, round: i + 1 }
    left -= size
  }
  return { day: left, of: sizes.at(-1) ?? 0, round: sizes.length }
}

/* ------------------------------------------------------------------ actions ---- */

const withPattern = (state: LabState, pattern: string): LabState => ({ ...state, pattern })

/** Read today. */
export function readToday(state: LabState): LabState {
  const last = state.pattern.at(-1)
  return last === '_' ? withPattern(state, `${state.pattern.slice(0, -1)}R`) : state
}

/** The day ends: if today was not read it becomes a miss, and a new unread day begins. */
export function nextDay(state: LabState): LabState {
  const closed = state.pattern.at(-1) === '_' ? `${state.pattern.slice(0, -1)}.` : state.pattern
  return withPattern(state, `${closed}_`)
}

/** Spend the restores the held streak needs, exactly as the server would. */
export function restoreHeld(state: LabState): LabState {
  const held = labSummary(state).held
  if (!held) return state
  const chars = [...state.pattern]
  for (const id of held.dayIds) chars[Number(id.slice(1)) - 1] = 'x'
  return withPattern(state, chars.join(''))
}

const CYCLE: Record<string, string> = { R: '.', '.': 'b', b: 'x', x: 'R', _: 'R' }

/** Edit history: tap a day to change what happened on it. */
export function cycleDay(state: LabState, index: number): LabState {
  const ch = state.pattern[index]
  if (ch === undefined) return state
  // Today can only be read or not yet read.
  const next = index === state.pattern.length - 1 ? (ch === 'R' ? '_' : 'R') : (CYCLE[ch] ?? ch)
  return withPattern(state, `${state.pattern.slice(0, index)}${next}${state.pattern.slice(index + 1)}`)
}

/** One round of this length, with every day so far in it. */
export const setRoundLength = (state: LabState, size: number): LabState => ({ ...state, rounds: [size] })

/** The next day, when it comes, is the first of a new round of this many days. */
export function startRoundTomorrow(state: LabState, size: number): LabState {
  const sizes = fitRounds(state.rounds, state.pattern.length)
  const kept: number[] = []
  let left = state.pattern.length
  for (const s of sizes) {
    if (left <= 0) break
    kept.push(Math.min(s, left))
    left -= s
  }
  return { ...state, rounds: [...kept, size] }
}

/** Day indexes from a day id of the lab (`d12` is index 11). */
export const indexOfDay = (id: string): number => Number(id.slice(1)) - 1

/* ------------------------------------------------------------------ presets ---- */

export interface LabPreset {
  key: string
  label: string
  /** What to look at, and what to do next. */
  hint: string
  state: LabState
}

const run = (n: number, tail = '_') => 'R'.repeat(n) + tail

export const PRESETS: LabPreset[] = [
  { key: 'fresh', label: 'Day 1', hint: 'Nothing read yet. Read today to begin.', state: { pattern: '_', rounds: [53] } },
  { key: 'building-3', label: 'Building: 3 of 7', hint: 'Progress, not a streak. Read today for day 4.', state: { pattern: run(3), rounds: [53] } },
  { key: 'unlock', label: 'Day 7 is next', hint: 'Six straight days. Read today to light the streak and unlock the shields.', state: { pattern: run(6), rounds: [53] } },
  { key: 'streak-12', label: 'Streak of 12', hint: 'A running streak with 8 shields unspent.', state: { pattern: run(12), rounds: [53] } },
  { key: 'building-miss', label: 'Miss while building', hint: 'Five days, then a miss: nothing to save, progress resets.', state: { pattern: 'RRRRR._', rounds: [53] } },
  { key: 'held-1', label: 'Held: 1 day missed', hint: 'A 10-day streak, yesterday missed. Use shields on it, or read today and use them later.', state: { pattern: 'RRRRRRRRRR._', rounds: [53] } },
  { key: 'held-2', label: 'Held: 2 days missed', hint: 'Two missed days cost two shields.', state: { pattern: 'RRRRRRRRRR.._', rounds: [53] } },
  { key: 'held-new-run', label: 'Held, new run of 8', hint: 'The old streak is still offered next to the new one.', state: { pattern: 'RRRRRRRRRR.RRRRRRRR_', rounds: [53] } },
  { key: 'held-two-gaps', label: 'Held across two gaps', hint: 'One tap covers both gaps: two shields.', state: { pattern: 'RRRRRRRRRR.RR.R_', rounds: [53] } },
  { key: 'too-big', label: 'Gap bigger than the pool', hint: 'A 20-day round has 3 shields; four missed days cannot be covered.', state: { pattern: 'RRRRRRR...._', rounds: [20] } },
  { key: 'spent', label: 'No shields left', hint: 'All 3 shields spent, then a miss: the streak lapses.', state: { pattern: 'RRRRRRRxRxRx._', rounds: [20] } },
  { key: 'new-round', label: 'Arrive on a streak in a new round', hint: 'A 7-day streak reaches a new round: a fresh pool on day 1.', state: { pattern: run(7), rounds: [7, 40] } },
  { key: 'new-round-fresh', label: 'Spent restores, new round', hint: 'The last round used all 3; the new one starts full.', state: { pattern: `RRRRRRRxRxRxRRRRRRRR${run(7)}`, rounds: [20, 40] } },
  { key: 'm14', label: 'Day 14 is next', hint: 'Read today for the 14-day milestone.', state: { pattern: run(13), rounds: [53] } },
  { key: 'm30', label: 'Day 30 is next', hint: 'Read today for the 30-day milestone.', state: { pattern: run(29), rounds: [60] } },
  { key: 'm100', label: 'Day 100 is next', hint: 'Read today for the 100-day milestone.', state: { pattern: run(99), rounds: [120] } },
]

/** Celebrations to preview without playing through a case. */
export const MOMENT_PREVIEWS = [
  { key: 'building', label: 'Day 3 of 7', moment: { kind: 'building', from: 2, to: 3, scale: 0, total: 8, remaining: 0, restoresJustUnlocked: false } },
  { key: 'unlocked', label: 'Streak unlocked (7)', moment: { kind: 'unlocked', from: 6, to: 7, scale: 3, total: 8, remaining: 8, restoresJustUnlocked: true } },
  { key: 'streak', label: 'Plain day (12)', moment: { kind: 'streak', from: 11, to: 12, scale: 1, total: 8, remaining: 8, restoresJustUnlocked: false } },
  { key: 'm14', label: 'Milestone 14', moment: { kind: 'milestone', from: 13, to: 14, scale: 2, total: 8, remaining: 8, restoresJustUnlocked: false } },
  { key: 'm50', label: 'Milestone 50', moment: { kind: 'milestone', from: 49, to: 50, scale: 3, total: 9, remaining: 9, restoresJustUnlocked: false } },
  { key: 'm100', label: 'Milestone 100', moment: { kind: 'milestone', from: 99, to: 100, scale: 3, total: 15, remaining: 15, restoresJustUnlocked: false } },
  { key: 'restored', label: 'Restored (10 to 12)', moment: { kind: 'restored', from: 10, to: 12, scale: 2, total: 8, remaining: 7, restoresJustUnlocked: false } },
] as const
