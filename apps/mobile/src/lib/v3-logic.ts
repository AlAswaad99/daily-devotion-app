import type { Language, MinuteOfDay, PartOfDay, StreakSummary } from '@abide/domain'
import { GREETINGS, MOTIVATIONS } from './i18n'
import { getMeta, setMeta } from '../db/database'
import { seededIndex } from './seeded'
import { eatMinuteOfDay } from './ministry-day'
import type { StreakState } from './streak-stage'

/**
 * The parts of the v3 prototype's logic class the app did not already have.
 *
 * The Ethiopian calendar and clock are **not** here: `@abide/domain` implements both
 * against kenat and the database's own `part_of_day_for`, with tests, and duplicating
 * the prototype's JDN arithmetic to satisfy the wording of the handoff would give the
 * app two answers to the same question. `packages/domain/test/ethiopic.test.ts` proves
 * the two agree.
 *
 * What is ported here is everything else the prototype decides: which greeting and
 * motivation line to show, which part of day the hero is dressed for, whether the
 * reminder window is open, and how the streak reads as a mood.
 */

/**
 * The hero's part of day, from the device clock.
 *
 * These boundaries are the prototype's (`autoKey`), and they are deliberately not the
 * ones in `partOfDayForMinute`. That function mirrors a database trigger and decides
 * when someone's *reminder* fires; this decides which sky to paint at the moment they
 * opened the app. A member reading at 5:30 in the morning should see a sunrise even
 * though their reminder window would still call that night.
 */
export const heroPartOfDay = (date = new Date()): PartOfDay => {
  const hour = date.getHours()
  if (hour >= 5 && hour < 12) return 'morning'
  if (hour >= 12 && hour < 17) return 'afternoon'
  if (hour >= 17 && hour < 21) return 'evening'
  return 'night'
}

/** Evening is the one sky bright enough that ink text reads better than paper text. */
export const heroTextIsDark = (part: PartOfDay): boolean => part === 'evening'

export function greetingFor(
  part: PartOfDay,
  language: Language,
  seed: string,
): string {
  const options = GREETINGS[language][part]
  return options[seededIndex(`g:${seed}`, options.length)] ?? options[0]!
}

export function motivationFor(language: Language, seed: string): string {
  const options = MOTIVATIONS[language]
  return options[seededIndex(`m:${seed}`, options.length)] ?? options[0]!
}

/**
 * Is the member inside their devotion window right now?
 *
 * `(nowMin − remMin + 1440) % 1440 < remDur`, from the prototype. The modulo is what
 * makes a window that crosses midnight work: 23:30 for an hour is open at 00:15.
 *
 * Both sides are on the ministry's clock (Addis Ababa), like the reminders themselves.
 */
export function windowIsOpen(
  start: MinuteOfDay,
  duration: number,
  now = new Date(),
): boolean {
  const nowMin = eatMinuteOfDay(now)
  return (nowMin - start + 1440) % 1440 < duration
}

/**
 * Whether to show the arrival signal: inside the window, not yet begun, streak alive.
 *
 * The prototype also suppresses it when the streak is out, and that is worth keeping —
 * someone who has lost their streak is met by a sad mascot, and a lantern celebrating
 * the hour on top of that reads as tone-deaf.
 */
export function reminderArrived(input: {
  remindersOn: boolean
  start: MinuteOfDay
  duration: number
  begunToday: boolean
  streak: StreakState
  now?: Date
}): boolean {
  if (!input.remindersOn || input.begunToday || input.streak === 'out') return false
  return windowIsOpen(input.start, input.duration, input.now ?? new Date())
}

export { missedRun, streakStage, streakState } from './streak-stage'
export type { StreakStage, StreakState } from './streak-stage'

/**
 * "Begin study" pressed today.
 *
 * Local and keyed on the ministry date, so it resets itself at the day boundary with
 * no clean-up and no sync. It drives one visual — whether the arrival signal is still
 * showing — and losing it on reinstall costs nothing.
 */
const begunKey = (ministryDate: string) => `abide.begun.${ministryDate}`

export async function hasBegunToday(ministryDate: string | null): Promise<boolean> {
  if (!ministryDate) return false
  return (await getMeta(begunKey(ministryDate))) === '1'
}

export async function markBegunToday(ministryDate: string | null): Promise<void> {
  if (!ministryDate) return
  await setMeta(begunKey(ministryDate), '1')
}
