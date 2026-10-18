/**
 * When unsent changes have waited long enough that the member should be asked to do something.
 *
 * Offline-first means a change made without a connection simply waits, and for a day or two that is
 * exactly right. After several days it is a risk: a lost or replaced phone takes the only copy with
 * it, and the streak the server knows about falls behind the one the member has been keeping. So
 * past this many days the Settings icon shows a dot and Settings shows a banner with the one action
 * that fixes it.
 */
export const OVERDUE_AFTER_DAYS = 4

const DAY_MS = 86_400_000

/** Whole days the oldest unsent change has been waiting; 0 when nothing is. */
export function unsyncedDays(oldestIso: string | null, now: Date = new Date()): number {
  if (!oldestIso) return 0
  const since = new Date(oldestIso).getTime()
  if (Number.isNaN(since)) return 0
  return Math.max(0, Math.floor((now.getTime() - since) / DAY_MS))
}

export const isSyncOverdue = (days: number): boolean => days >= OVERDUE_AFTER_DAYS
