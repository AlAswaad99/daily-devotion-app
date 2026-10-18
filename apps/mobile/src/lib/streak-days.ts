/**
 * The last few days, for the streak strip.
 *
 * Dates are ISO strings (`YYYY-MM-DD`) in ministry time, as everywhere else, and the arithmetic is
 * done in UTC so a phone's own time zone cannot move a day.
 */

export type StripLength = 3 | 7 | 30

export const STRIP_LENGTHS: readonly StripLength[] = [3, 7, 30]

export const isStripLength = (value: unknown): value is StripLength =>
  value === 3 || value === 7 || value === 30

const DAY_MS = 86_400_000

const parse = (iso: string): number => {
  const [y, m, d] = iso.split('-').map(Number)
  return Date.UTC(y!, m! - 1, d!)
}

const format = (ms: number): string => {
  const date = new Date(ms)
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`
}

/** `count` days ending on `today`, oldest first. */
export function lastDays(today: string, count: number): string[] {
  const end = parse(today)
  return Array.from({ length: count }, (_, i) => format(end - (count - 1 - i) * DAY_MS))
}

/** 0 for Sunday, as `getUTCDay`, which is also how the month calendar's weekday heads run. */
export const weekdayOf = (iso: string): number => new Date(parse(iso)).getUTCDay()
