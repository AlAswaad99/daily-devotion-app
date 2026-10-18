import { eatDate } from './local-ladder'

/**
 * What "today" is on this phone.
 *
 * The server's date, cached at the last sync, is only ever as fresh as that sync. A member who
 * was last online last night and opens the app at six this morning would otherwise be shown
 * yesterday's devotion as "today's", and a completion made against it would be guessed as on
 * time and then judged late by the server. So the phone's own clock, read in Addis Ababa time,
 * moves the date forward — never back, and never trusted for anything the server decides: the
 * server still judges every completion against its own clock and the device's last sync.
 *
 * `null` while nothing has ever synced, which the screens already treat as "not synced yet".
 */
export function effectiveToday(cached: string | null, now: Date = new Date()): string | null {
  if (!cached) return null
  const phone = eatDate(now)
  return phone > cached ? phone : cached
}

/** True when the phone has moved past the last date the server told it about. */
export function todayIsAhead(cached: string | null, now: Date = new Date()): boolean {
  return cached !== null && eatDate(now) > cached
}

/**
 * The minute of the day in Addis Ababa, 0 to 1439.
 *
 * The member's devotion window is a time in the ministry's clock, the same one the reminders fire
 * on, so "is the window open now" has to be asked in that clock too. Asked in the phone's, a
 * member abroad sees the arrival lantern hours away from when the reminder arrives.
 */
export function eatMinuteOfDay(now: Date = new Date()): number {
  const eat = new Date(now.getTime() + 3 * 3_600_000)
  return eat.getUTCHours() * 60 + eat.getUTCMinutes()
}
