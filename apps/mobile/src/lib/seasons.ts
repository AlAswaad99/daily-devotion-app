import { getHolidaysForYear } from 'kenat'
import { toEthiopic, toIso } from '@abide/domain'

/**
 * The Ethiopian holidays the app dresses up for, worked out from the calendar and never entered by
 * hand: Enkutatash (new year), Meskel, Genna (Christmas), Timkat (Epiphany) and Fasika (Easter).
 * The first four fall on fixed Ethiopian dates; Fasika moves, and comes from kenat's Bahire Hasab.
 *
 * Each is a *season* of three days — the day before, the day, the day after — because a holiday
 * that is only on screen for the one day is easy to miss. While one is in effect Elfie wears its
 * accessory wherever she appears, and the app icon is its alternate (see `lib/seasonal-icon`).
 */
export type Season = 'enkutatash' | 'meskel' | 'gena' | 'timket' | 'fasika'

export type SeasonAccessory = 'daisy' | 'shamma' | 'halo'

export interface SeasonInfo {
  key: Season
  /** What Elfie wears. Several holidays can share one. */
  accessory: SeasonAccessory
  /** kenat's key for the holiday. */
  holiday: string
}

export const SEASONS: readonly SeasonInfo[] = [
  { key: 'enkutatash', accessory: 'daisy', holiday: 'enkutatash' },
  { key: 'meskel', accessory: 'daisy', holiday: 'meskel' },
  { key: 'gena', accessory: 'shamma', holiday: 'gena' },
  { key: 'timket', accessory: 'shamma', holiday: 'timket' },
  { key: 'fasika', accessory: 'halo', holiday: 'fasika' },
]

/** Days before and after the holiday itself. */
export const SEASON_MARGIN = 1

const DAY_MS = 86_400_000

const dayNumber = (iso: string): number => {
  const [y, m, d] = iso.split('-').map(Number)
  return Math.round(Date.UTC(y!, m! - 1, d!) / DAY_MS)
}

/** Gregorian ISO dates of the holidays that could be near a date: this Ethiopian year's and the next's. */
function holidayDates(iso: string): Array<{ info: SeasonInfo; date: string }> {
  const year = toEthiopic(iso).year
  const found: Array<{ info: SeasonInfo; date: string }> = []
  // Next year's too: the day before Enkutatash is in the last days of Pagume, a year earlier.
  for (const y of [year, year + 1]) {
    const holidays = getHolidaysForYear(y)
    for (const info of SEASONS) {
      const holiday = holidays.find((h) => h.key === info.holiday)
      if (holiday) found.push({ info, date: toIso(holiday.ethiopian) })
    }
  }
  return found
}

/** The holiday season a ministry date (`YYYY-MM-DD`) falls in, or `null` on an ordinary day. */
export function seasonOn(iso: string | null | undefined): SeasonInfo | null {
  if (!iso) return null
  const today = dayNumber(iso)
  for (const { info, date } of holidayDates(iso)) {
    if (Math.abs(today - dayNumber(date)) <= SEASON_MARGIN) return info
  }
  return null
}
